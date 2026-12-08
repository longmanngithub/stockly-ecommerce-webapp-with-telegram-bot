<?php

namespace App\Services;

use App\Jobs\SendTelegramNotificationJob;
use App\Models\Activity;
use App\Models\CrmActivityPlan;
use App\Models\CrmLead;
use App\Models\CrmLostReason;
use App\Models\CrmRecurringPlan;
use App\Models\CrmStage;
use App\Models\CrmTag;
use App\Models\MailMessage;
use App\Models\Partner;
use App\Models\PlatformSetting;
use App\Models\SaleOrder;
use App\Models\SalesTeam;
use App\Models\SalesTeamMember;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CrmService
{
    public function __construct(
        private readonly OrderService $orders,
        private readonly SequenceService $sequence,
    ) {
    }

    public function defaultStage(?int $teamId = null, bool $won = false): CrmStage
    {
        $query = CrmStage::query();
        if ($won) {
            $query->where('is_won', true);
        } else {
            $query->where('is_won', false);
        }

        if ($teamId) {
            $teamStage = (clone $query)->where('team_id', $teamId)->orderBy('sequence')->orderBy('id')->first();
            if ($teamStage) {
                return $teamStage;
            }
        }

        $stage = (clone $query)->whereNull('team_id')->orderBy('sequence')->orderBy('id')->first()
            ?? $query->orderBy('sequence')->orderBy('id')->first();

        if ($stage) {
            return $stage;
        }

        return CrmStage::firstOrCreate(
            ['name' => $won ? 'Won' : 'New'],
            [
                'sequence' => $won ? 70 : 1,
                'is_won' => $won,
                'default_probability' => $won ? 100 : 15,
            ]
        );
    }

    public function createLead(array $data, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $teamId = isset($data['team_id']) && $data['team_id'] !== '' ? (int) $data['team_id'] : null;
        $stage = !empty($data['stage_id'])
            ? CrmStage::findOrFail((int) $data['stage_id'])
            : $this->defaultStage($teamId, false);

        $partner = !empty($data['partner_id']) ? Partner::find((int) $data['partner_id']) : null;
        $rawType = (string) ($data['type'] ?? 'opportunity');
        $type = in_array($rawType, ['lead', 'opportunity'], true) ? $rawType : 'opportunity';

        $settings = PlatformSetting::current();
        if ($type === 'lead' && !$settings->crm_use_leads && empty($data['force_lead'])) {
            $type = 'opportunity';
        }

        $userId = array_key_exists('user_id', $data)
            ? ($data['user_id'] !== null && $data['user_id'] !== '' ? (int) $data['user_id'] : null)
            : ($actor?->id);

        $now = now();

        $lead = DB::transaction(function () use ($data, $stage, $partner, $type, $teamId, $userId, $now, $actor): CrmLead {
            $reference = $this->sequence->nextByCode('crm.lead');
            $lead = new CrmLead([
                'reference' => $reference,
                'name' => $this->cleanText((string) $data['name'], 200),
                'type' => $type,
                'active' => true,
                'priority' => max(0, min(3, (int) ($data['priority'] ?? 0))),
                'won_status' => $stage->is_won ? 'won' : 'pending',
                'stage_id' => $stage->id,
                'user_id' => $userId,
                'team_id' => $teamId,
                'partner_id' => $partner?->id,
                'recurring_plan_id' => !empty($data['recurring_plan_id']) ? (int) $data['recurring_plan_id'] : null,
                'expected_revenue' => max(0, round((float) ($data['expected_revenue'] ?? 0), 2)),
                'recurring_revenue' => max(0, round((float) ($data['recurring_revenue'] ?? 0), 2)),
                'contact_name' => $this->nullableCleanText($data['contact_name'] ?? $partner?->name, 120),
                'partner_name' => $this->nullableCleanText($data['partner_name'] ?? ($partner?->is_company ? $partner->name : null), 160),
                'job_position' => $this->nullableCleanText($data['job_position'] ?? null, 120),
                'email_from' => $this->nullableCleanEmail($data['email_from'] ?? $partner?->email),
                'phone' => $this->nullableCleanText($data['phone'] ?? $partner?->phone, 40),
                'website' => $this->nullableSafeUrl($data['website'] ?? null),
                'street' => $this->nullableCleanText($data['street'] ?? $partner?->street, 160),
                'city' => $this->nullableCleanText($data['city'] ?? $partner?->city, 80),
                'zip' => $this->nullableCleanText($data['zip'] ?? $partner?->zip, 24),
                'country_code' => $this->nullableCountry($data['country_code'] ?? $partner?->country_code),
                'referred' => $this->nullableCleanText($data['referred'] ?? null, 120),
                'telegram_chat_id' => $this->nullableCleanText($data['telegram_chat_id'] ?? $partner?->telegram_chat_id, 64),
                'telegram_username' => $this->nullableCleanText($data['telegram_username'] ?? $partner?->telegram_username, 64),
                'description' => $this->nullableCleanText($data['description'] ?? null, 4000),
                'source' => in_array(($rawSource = (string) ($data['source'] ?? 'manual')), ['manual', 'web', 'telegram', 'email', 'referral'], true)
                    ? $rawSource
                    : 'manual',
                'utm_campaign' => $this->nullableCleanText($data['utm_campaign'] ?? null, 80),
                'utm_medium' => $this->nullableCleanText($data['utm_medium'] ?? null, 80),
                'utm_source' => $this->nullableCleanText($data['utm_source'] ?? null, 80),
                'date_deadline' => $data['date_deadline'] ?? null,
                'date_open' => $userId ? $now : null,
                'date_closed' => $stage->is_won ? $now : null,
                'date_conversion' => $type === 'opportunity' ? $now : null,
                'date_last_stage_update' => $now,
                'day_open' => 0,
                'day_close' => 0,
            ]);

            $lead->setRelation('stage', $stage);
            $autoProb = $this->computeAutomatedProbability($lead);
            $lead->automated_probability = $autoProb;

            if (isset($data['probability']) && $data['probability'] !== null && $data['probability'] !== '') {
                $manualProb = max(0.0, min(100.0, round((float) $data['probability'], 2)));
                $lead->probability = $stage->is_won ? 100.0 : $manualProb;
                $lead->is_automated_probability = abs($lead->probability - $autoProb) < 0.01;
            } else {
                $lead->probability = $stage->is_won ? 100.0 : $autoProb;
                $lead->is_automated_probability = true;
            }

            $this->applyDerivedMetrics($lead);
            $lead->save();

            if (!empty($data['tag_ids']) && is_array($data['tag_ids'])) {
                $validTagIds = CrmTag::whereIn('id', array_map('intval', $data['tag_ids']))->pluck('id')->all();
                $lead->tags()->sync($validTagIds);
            }

            $this->logChatter(
                $lead,
                $actor ? "Lead {$lead->reference} created by {$actor->name}." : "External lead {$lead->reference} captured via {$lead->source}.",
                'Lead Created'
            );

            return $lead;
        });

        AuditLogger::record('crm.lead_created', 'crm_lead', $lead->reference, ['type' => $lead->type, 'source' => $lead->source], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.created', $lead);

        return $lead->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function updateLead(CrmLead $lead, array $data, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $changes = [];
        $now = now();

        DB::transaction(function () use ($lead, $data, $now, &$changes): void {
            if (array_key_exists('partner_id', $data)) {
                $partner = $data['partner_id'] ? Partner::find((int) $data['partner_id']) : null;
                $lead->partner_id = $partner?->id;
                if ($partner) {
                    $lead->contact_name = $lead->contact_name ?: $partner->name;
                    $lead->email_from = $lead->email_from ?: $partner->email;
                    $lead->phone = $lead->phone ?: $partner->phone;
                    $lead->country_code = $lead->country_code ?: $partner->country_code;
                }
            }

            if (array_key_exists('stage_id', $data) && (int) $data['stage_id'] !== (int) $lead->stage_id) {
                $newStage = CrmStage::findOrFail((int) $data['stage_id']);
                $oldName = $lead->stage?->name ?? 'Stage';
                $lead->stage_id = $newStage->id;
                $lead->setRelation('stage', $newStage);
                $lead->date_last_stage_update = $now;
                $changes[] = "Stage: {$oldName} -> {$newStage->name}";

                if ($newStage->is_won) {
                    $lead->won_status = 'won';
                    $lead->active = true;
                    $lead->lost_reason_id = null;
                    $lead->probability = 100.0;
                    $lead->automated_probability = 100.0;
                    $lead->is_automated_probability = true;
                    $lead->date_closed = $lead->date_closed ?? $now;
                    $lead->day_close = $this->diffDays($lead->created_at ?? $now, $lead->date_closed);
                } elseif ($lead->won_status === 'won') {
                    $lead->won_status = 'pending';
                    $lead->date_closed = null;
                    $lead->day_close = 0;
                    $auto = $this->computeAutomatedProbability($lead);
                    $lead->automated_probability = $auto;
                    $lead->probability = $auto;
                    $lead->is_automated_probability = true;
                } elseif ($lead->is_automated_probability) {
                    $auto = $this->computeAutomatedProbability($lead);
                    $lead->automated_probability = $auto;
                    $lead->probability = $auto;
                }
            }

            if (array_key_exists('user_id', $data) && $data['user_id'] !== $lead->user_id) {
                $newUid = $data['user_id'] !== null && $data['user_id'] !== '' ? (int) $data['user_id'] : null;
                $lead->user_id = $newUid;
                if ($newUid && !$lead->date_open) {
                    $lead->date_open = $now;
                    $lead->day_open = $this->diffDays($lead->created_at ?? $now, $now);
                }
                $changes[] = 'Salesperson updated';
            }

            if (array_key_exists('team_id', $data)) {
                $lead->team_id = $data['team_id'] !== null && $data['team_id'] !== '' ? (int) $data['team_id'] : null;
            }

            if (array_key_exists('recurring_plan_id', $data)) {
                $lead->recurring_plan_id = $data['recurring_plan_id'] !== null && $data['recurring_plan_id'] !== '' ? (int) $data['recurring_plan_id'] : null;
            }

            $textFields = [
                'name' => 200,
                'contact_name' => 120,
                'partner_name' => 160,
                'job_position' => 120,
                'phone' => 40,
                'street' => 160,
                'city' => 80,
                'zip' => 24,
                'referred' => 120,
                'description' => 4000,
                'utm_campaign' => 80,
                'utm_medium' => 80,
                'utm_source' => 80,
            ];
            foreach ($textFields as $field => $maxLen) {
                if (array_key_exists($field, $data)) {
                    $lead->{$field} = $field === 'name'
                        ? $this->cleanText((string) $data[$field], $maxLen)
                        : $this->nullableCleanText($data[$field], $maxLen);
                }
            }

            if (array_key_exists('email_from', $data)) {
                $lead->email_from = $this->nullableCleanEmail($data['email_from']);
            }
            if (array_key_exists('website', $data)) {
                $lead->website = $this->nullableSafeUrl($data['website']);
            }
            if (array_key_exists('country_code', $data)) {
                $lead->country_code = $this->nullableCountry($data['country_code']);
            }
            if (array_key_exists('priority', $data)) {
                $lead->priority = max(0, min(3, (int) $data['priority']));
            }
            if (array_key_exists('expected_revenue', $data)) {
                $oldRev = (float) $lead->expected_revenue;
                $lead->expected_revenue = max(0, round((float) $data['expected_revenue'], 2));
                if (abs($oldRev - $lead->expected_revenue) >= 0.01) {
                    $changes[] = 'Expected revenue: $' . number_format($lead->expected_revenue, 2);
                }
            }
            if (array_key_exists('recurring_revenue', $data)) {
                $lead->recurring_revenue = max(0, round((float) $data['recurring_revenue'], 2));
            }
            if (array_key_exists('date_deadline', $data)) {
                $lead->date_deadline = $data['date_deadline'] ?: null;
            }
            if (array_key_exists('active', $data)) {
                $lead->active = (bool) $data['active'];
            }
            if (array_key_exists('probability', $data) && $data['probability'] !== null && $data['probability'] !== '') {
                $prob = max(0.0, min(100.0, round((float) $data['probability'], 2)));
                $lead->probability = $lead->won_status === 'won' ? 100.0 : $prob;
                $lead->is_automated_probability = abs($lead->probability - (float) $lead->automated_probability) < 0.01;
            }

            $this->applyDerivedMetrics($lead);
            $lead->save();

            if (array_key_exists('tag_ids', $data) && is_array($data['tag_ids'])) {
                $validTagIds = CrmTag::whereIn('id', array_map('intval', $data['tag_ids']))->pluck('id')->all();
                $lead->tags()->sync($validTagIds);
            }

            if (!empty($changes)) {
                $this->logChatter($lead, implode('; ', $changes), 'Deal Updated');
            }
        });

        AuditLogger::record('crm.lead_updated', 'crm_lead', $lead->reference, ['changes' => $changes], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.updated', $lead);

        return $lead->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function moveStage(CrmLead $lead, int $stageId, ?User $actor = null, ?Request $request = null): CrmLead
    {
        return $this->updateLead($lead, ['stage_id' => $stageId], $actor, $request);
    }

    public function markWon(CrmLead $lead, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $wonStage = $this->defaultStage($lead->team_id, true);
        $now = now();

        DB::transaction(function () use ($lead, $wonStage, $now, $actor): void {
            $lead->stage_id = $wonStage->id;
            $lead->type = 'opportunity';
            $lead->won_status = 'won';
            $lead->active = true;
            $lead->lost_reason_id = null;
            $lead->lost_feedback = null;
            $lead->probability = 100.0;
            $lead->automated_probability = 100.0;
            $lead->is_automated_probability = true;
            $lead->date_closed = $now;
            $lead->date_last_stage_update = $now;
            $lead->day_close = $this->diffDays($lead->created_at ?? $now, $now);
            $lead->setRelation('stage', $wonStage);
            $this->applyDerivedMetrics($lead);
            $lead->save();

            $who = $actor?->name ?? 'System';
            $this->logChatter(
                $lead,
                "Opportunity {$lead->reference} marked WON by {$who} (\${$lead->expected_revenue}).",
                'Deal Won'
            );
        });

        AuditLogger::record('crm.lead_won', 'crm_lead', $lead->reference, ['expected_revenue' => $lead->expected_revenue], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.won', $lead);

        // Staff Telegram celebration notification when bot token is configured
        SendTelegramNotificationJob::dispatch(
            '',
            "CRM Deal Won: {$lead->reference}",
            "🏆 <b>CRM OPPORTUNITY WON</b>\n━━━━━━━━━━━━━━\n"
            . 'Deal: <b>' . e($lead->name) . "</b> (<code>{$lead->reference}</code>)\n"
            . 'Customer: ' . e($lead->partner?->name ?? $lead->contact_name ?? 'Prospect') . "\n"
            . 'Expected Revenue: <b>$' . number_format((float) $lead->expected_revenue, 2) . ' USD</b>',
            true
        );

        return $lead->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function markLost(CrmLead $lead, ?int $lostReasonId, ?string $feedback = null, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $reason = $lostReasonId ? CrmLostReason::findOrFail($lostReasonId) : null;
        $now = now();
        $cleanFeedback = $this->nullableCleanText($feedback, 1000);

        DB::transaction(function () use ($lead, $reason, $cleanFeedback, $now, $actor): void {
            $lead->won_status = 'lost';
            $lead->active = false;
            $lead->lost_reason_id = $reason?->id;
            $lead->lost_feedback = $cleanFeedback;
            $lead->probability = 0.0;
            $lead->is_automated_probability = false;
            $lead->date_closed = $now;
            $lead->day_close = $this->diffDays($lead->created_at ?? $now, $now);
            $this->applyDerivedMetrics($lead);
            $lead->save();

            $reasonLabel = $reason?->name ?? 'Unspecified';
            $who = $actor?->name ?? 'System';
            $this->logChatter(
                $lead,
                "Marked LOST by {$who}. Reason: {$reasonLabel}" . ($cleanFeedback ? " — {$cleanFeedback}" : ''),
                'Deal Lost'
            );
        });

        AuditLogger::record('crm.lead_lost', 'crm_lead', $lead->reference, ['lost_reason' => $reason?->name], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.lost', $lead);

        return $lead->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function restore(CrmLead $lead, ?User $actor = null, ?Request $request = null): CrmLead
    {
        DB::transaction(function () use ($lead, $actor): void {
            $stage = $lead->stage;
            if ($stage && $stage->is_won) {
                $stage = $this->defaultStage($lead->team_id, false);
                $lead->stage_id = $stage->id;
                $lead->setRelation('stage', $stage);
            }
            $lead->active = true;
            $lead->won_status = 'pending';
            $lead->lost_reason_id = null;
            $lead->lost_feedback = null;
            $lead->date_closed = null;
            $lead->day_close = 0;
            $lead->date_last_stage_update = now();
            $auto = $this->computeAutomatedProbability($lead);
            $lead->automated_probability = $auto;
            $lead->probability = $auto;
            $lead->is_automated_probability = true;
            $this->applyDerivedMetrics($lead);
            $lead->save();

            $who = $actor?->name ?? 'System';
            $this->logChatter($lead, "Restored to active pipeline by {$who}.", 'Deal Restored');
        });

        AuditLogger::record('crm.lead_restored', 'crm_lead', $lead->reference, [], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.updated', $lead);

        return $lead->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function convertToOpportunity(CrmLead $lead, array $opts, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $action = (string) ($opts['action'] ?? 'convert'); // convert | merge
        $partnerAction = (string) ($opts['partner_action'] ?? ($lead->partner_id ? 'exist' : 'create')); // create | exist | nothing

        $result = DB::transaction(function () use ($lead, $opts, $action, $partnerAction, $actor): CrmLead {
            if ($action === 'merge' && !empty($opts['duplicated_lead_ids']) && is_array($opts['duplicated_lead_ids'])) {
                $ids = array_values(array_unique(array_merge([$lead->id], array_map('intval', $opts['duplicated_lead_ids']))));
                $targetId = !empty($opts['target_lead_id']) ? (int) $opts['target_lead_id'] : null;
                $lead = $this->mergeLeadsInternal($ids, $targetId, $actor);
            }

            if ($partnerAction === 'exist' && !empty($opts['partner_id'])) {
                $lead->partner_id = Partner::findOrFail((int) $opts['partner_id'])->id;
            } elseif ($partnerAction === 'create' && !$lead->partner_id) {
                $partner = $this->findOrCreatePartnerForLead($lead);
                $lead->partner_id = $partner->id;
            } elseif ($partnerAction === 'nothing') {
                $lead->partner_id = null;
            }

            if (array_key_exists('user_id', $opts)) {
                $lead->user_id = $opts['user_id'] ? (int) $opts['user_id'] : null;
            } elseif (!$lead->user_id && $actor) {
                $lead->user_id = $actor->id;
            }

            if (array_key_exists('team_id', $opts)) {
                $lead->team_id = $opts['team_id'] ? (int) $opts['team_id'] : null;
            }

            $lead->type = 'opportunity';
            $lead->date_conversion = $lead->date_conversion ?? now();
            if ($lead->user_id && !$lead->date_open) {
                $lead->date_open = now();
                $lead->day_open = $this->diffDays($lead->created_at ?? now(), now());
            }
            $lead->date_last_stage_update = now();

            $auto = $this->computeAutomatedProbability($lead);
            $lead->automated_probability = $auto;
            if ($lead->is_automated_probability) {
                $lead->probability = $auto;
            }
            $this->applyDerivedMetrics($lead);
            $lead->save();

            $this->logChatter($lead, "Converted from Lead to Opportunity ({$partnerAction} customer).", 'Lead Converted');

            return $lead;
        });

        AuditLogger::record('crm.lead_converted', 'crm_lead', $result->reference, ['partner_id' => $result->partner_id], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.updated', $result);

        return $result->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    public function findDuplicates(CrmLead $lead): Collection
    {
        $email = $lead->email_from ? strtolower(trim($lead->email_from)) : null;
        $phoneDigits = $lead->phone ? preg_replace('/\D+/', '', $lead->phone) : '';
        $partnerId = $lead->partner_id;

        if (!$email && !$partnerId && strlen((string) $phoneDigits) < 7) {
            return collect();
        }

        return CrmLead::with(['stage', 'salesperson', 'team', 'partner'])
            ->where('id', '!=', $lead->id)
            ->where(function ($q) use ($email, $partnerId, $phoneDigits) {
                $hasCondition = false;
                if ($email) {
                    $q->whereRaw('LOWER(email_from) = ?', [$email]);
                    $hasCondition = true;
                }
                if ($partnerId) {
                    $hasCondition ? $q->orWhere('partner_id', $partnerId) : $q->where('partner_id', $partnerId);
                    $hasCondition = true;
                }
                if ($phoneDigits && strlen($phoneDigits) >= 7) {
                    $tail = substr($phoneDigits, -7);
                    $hasCondition ? $q->orWhere('phone', 'like', "%{$tail}") : $q->where('phone', 'like', "%{$tail}");
                }
            })
            ->latest('id')
            ->limit(20)
            ->get();
    }

    public function mergeLeads(array $leadIds, ?int $targetId = null, ?User $actor = null, ?Request $request = null): CrmLead
    {
        $ids = array_values(array_unique(array_map('intval', $leadIds)));
        if (count($ids) < 2) {
            throw ValidationException::withMessages(['lead_ids' => ['Select at least 2 leads or opportunities to merge.']]);
        }

        $survivor = DB::transaction(fn () => $this->mergeLeadsInternal($ids, $targetId, $actor));

        AuditLogger::record('crm.leads_merged', 'crm_lead', $survivor->reference, ['merged_ids' => $ids], $actor, $request);
        $this->broadcastLeadEvent('crm.lead.updated', $survivor);

        return $survivor->fresh(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);
    }

    private function mergeLeadsInternal(array $ids, ?int $targetId, ?User $actor): CrmLead
    {
        $leads = CrmLead::with('tags')->whereIn('id', $ids)->orderByDesc('expected_revenue')->orderBy('id')->get();
        if ($leads->count() < 2) {
            throw ValidationException::withMessages(['lead_ids' => ['Matching CRM records were not found.']]);
        }

        $survivor = $targetId ? ($leads->firstWhere('id', $targetId) ?? $leads->first()) : ($leads->firstWhere('type', 'opportunity') ?? $leads->first());
        $others = $leads->where('id', '!=', $survivor->id);

        $tagIds = $survivor->tags->pluck('id')->all();
        $maxExpected = (float) $survivor->expected_revenue;
        $maxRecurring = (float) $survivor->recurring_revenue;
        $notes = array_filter([$survivor->description]);
        $absorbedRefs = [];

        foreach ($others as $other) {
            $absorbedRefs[] = $other->reference;
            $maxExpected = max($maxExpected, (float) $other->expected_revenue);
            $maxRecurring = max($maxRecurring, (float) $other->recurring_revenue);
            $survivor->partner_id = $survivor->partner_id ?? $other->partner_id;
            $survivor->user_id = $survivor->user_id ?? $other->user_id;
            $survivor->team_id = $survivor->team_id ?? $other->team_id;
            $survivor->contact_name = $survivor->contact_name ?: $other->contact_name;
            $survivor->partner_name = $survivor->partner_name ?: $other->partner_name;
            $survivor->email_from = $survivor->email_from ?: $other->email_from;
            $survivor->phone = $survivor->phone ?: $other->phone;
            $survivor->country_code = $survivor->country_code ?: $other->country_code;
            $survivor->recurring_plan_id = $survivor->recurring_plan_id ?? $other->recurring_plan_id;
            if ($other->description && $other->description !== $survivor->description) {
                $notes[] = "[Merged {$other->reference}] {$other->description}";
            }
            foreach ($other->tags as $tag) {
                $tagIds[] = $tag->id;
            }

            SaleOrder::where('opportunity_id', $other->id)->update(['opportunity_id' => $survivor->id]);
            Activity::where('res_model', 'crm.lead')->where('res_id', (string) $other->id)->update(['res_id' => (string) $survivor->id]);
            MailMessage::where('model', 'crm.lead')->where('res_id', $other->id)->update(['res_id' => $survivor->id]);

            $other->active = false;
            $other->save();
        }

        $survivor->type = 'opportunity';
        $survivor->active = true;
        $survivor->expected_revenue = round($maxExpected, 2);
        $survivor->recurring_revenue = round($maxRecurring, 2);
        $survivor->description = !empty($notes) ? mb_substr(implode("\n\n", $notes), 0, 4000) : null;
        $this->applyDerivedMetrics($survivor);
        $survivor->save();

        if (!empty($tagIds)) {
            $survivor->tags()->sync(array_values(array_unique($tagIds)));
        }

        $who = $actor?->name ?? 'System';
        $this->logChatter($survivor, "Merged " . implode(', ', $absorbedRefs) . " into {$survivor->reference} by {$who}.", 'Opportunities Merged');

        return $survivor;
    }

    public function createQuotation(CrmLead $lead, array $payload, ?User $actor = null, ?string $requestId = null): SaleOrder
    {
        $partnerId = !empty($payload['partner_id']) ? (int) $payload['partner_id'] : $lead->partner_id;
        if (!$partnerId) {
            $partner = $this->findOrCreatePartnerForLead($lead);
            $partnerId = $partner->id;
            $lead->partner_id = $partnerId;
            $lead->save();
        }

        $orderInput = array_merge($payload, [
            'partner_id' => $partnerId,
            'opportunity_id' => $lead->id,
            'sales_team_id' => $payload['sales_team_id'] ?? $lead->team_id,
            'salesperson_id' => $payload['salesperson_id'] ?? $lead->user_id ?? $actor?->id,
            'utm_campaign' => $payload['utm_campaign'] ?? $lead->utm_campaign,
            'utm_medium' => $payload['utm_medium'] ?? $lead->utm_medium,
            'utm_source' => $payload['utm_source'] ?? $lead->utm_source,
            'auto_confirm' => (bool) ($payload['auto_confirm'] ?? false),
            'payment_state' => 'unpaid',
            'source' => 'web',
        ]);

        $order = $this->orders->place($orderInput, null, $requestId);

        if ((float) $order->amount_untaxed > (float) $lead->expected_revenue) {
            $lead->expected_revenue = round((float) $order->amount_untaxed, 2);
            $this->applyDerivedMetrics($lead);
            $lead->save();
            $this->logChatter(
                $lead,
                "Expected revenue updated to \$" . number_format($lead->expected_revenue, 2) . " from quotation {$order->name}.",
                'Revenue Synced'
            );
        }

        if ($lead->type !== 'opportunity') {
            $lead->type = 'opportunity';
            $lead->date_conversion = $lead->date_conversion ?? now();
            $lead->save();
        }

        $this->logChatter($lead, "Quotation {$order->name} (\$" . number_format((float) $order->amount_total, 2) . ") created from opportunity.", 'Quotation Linked');
        $this->broadcastLeadEvent('crm.lead.updated', $lead);

        return $order;
    }

    public function launchActivityPlan(CrmLead $lead, int $planId, ?User $actor = null): array
    {
        $plan = CrmActivityPlan::where('active', true)->findOrFail($planId);
        $steps = is_array($plan->steps) ? $plan->steps : [];
        $assigneeId = $lead->user_id ?? $actor?->id;
        $created = [];

        foreach ($steps as $step) {
            $delay = max(0, (int) ($step['delay_days'] ?? 1));
            $type = in_array(($step['activity_type'] ?? 'todo'), ['call', 'email', 'meeting', 'todo'], true)
                ? (string) $step['activity_type']
                : 'todo';
            $summary = $this->cleanText((string) ($step['summary'] ?? 'Follow up'), 160);
            if ($summary === '') {
                continue;
            }
            $created[] = Activity::create([
                'res_model' => 'crm.lead',
                'res_id' => (string) $lead->id,
                'activity_type' => $type,
                'summary' => $summary,
                'due_date' => now()->addDays($delay)->toDateString(),
                'assigned_to_id' => $assigneeId,
                'state' => 'open',
            ]);
        }

        $this->logChatter($lead, "Launched activity plan \"{$plan->name}\" (" . count($created) . " scheduled activities).", 'Activity Plan');

        return $created;
    }

    public function postNote(CrmLead $lead, string $body, string $channel = 'note', ?string $subject = null, ?User $actor = null): MailMessage
    {
        $cleanBody = $this->cleanText($body, 2000);
        if ($channel === 'email') {
            $recipient = $this->nullableCleanEmail($lead->email_from ?? $lead->partner?->email);
            if (!$recipient) {
                throw ValidationException::withMessages(['email_from' => ['Customer email is required before sending an email from Chatter.']]);
            }
            $rawSubject = $subject ? $this->cleanText($subject, 160) : "Stockly Update: {$lead->name} ({$lead->reference})";
            $safeSubject = str_replace(["\r", "\n"], ' ', $rawSubject);

            return SmtpMailer::send(
                $recipient,
                $safeSubject,
                $cleanBody,
                'crm.lead',
                $lead->id
            );
        }

        return MailMessage::create([
            'model' => 'crm.lead',
            'res_id' => $lead->id,
            'channel' => 'note',
            'recipient' => $actor?->email ?? 'staff',
            'subject' => 'Internal Note',
            'body' => $cleanBody,
            'status' => 'logged',
        ]);
    }

    /**
     * Naive Bayes Predictive Lead Scoring (PLS).
     * Combines empirical win-rate priors across stage, country, source, email_state, and phone_state
     * with Laplace smoothing, falling back to stage default probability on sparse data.
     */
    public function computeAutomatedProbability(CrmLead $lead): float
    {
        $stage = $lead->stage ?? CrmStage::find($lead->stage_id);
        if ($stage && $stage->is_won) {
            return 100.0;
        }
        if ($lead->won_status === 'lost') {
            return 0.0;
        }

        $settings = PlatformSetting::current();
        if (!$settings->crm_predictive_scoring) {
            return (float) ($stage?->default_probability ?? 20.0);
        }

        $closed = CrmLead::whereIn('won_status', ['won', 'lost'])
            ->select(['stage_id', 'country_code', 'source', 'email_from', 'phone', 'won_status'])
            ->get();

        if ($closed->count() < 5) {
            return (float) ($stage?->default_probability ?? 20.0);
        }

        $wonCount = $closed->where('won_status', 'won')->count();
        $lostCount = $closed->where('won_status', 'lost')->count();
        if ($wonCount === 0 || $lostCount === 0) {
            return (float) ($stage?->default_probability ?? 20.0);
        }

        $logOdds = log(($wonCount + 1) / ($lostCount + 1));

        $features = [
            ['stage_id', (string) ($lead->stage_id ?? '0')],
            ['country_code', strtoupper((string) ($lead->country_code ?? 'UNKNOWN'))],
            ['source', strtolower((string) ($lead->source ?? 'manual'))],
            ['email_state', $lead->emailState()],
            ['phone_state', $lead->phoneState()],
        ];

        foreach ($features as [$key, $val]) {
            $w = 0;
            $l = 0;
            foreach ($closed as $row) {
                $rowVal = match ($key) {
                    'stage_id' => (string) $row->stage_id,
                    'country_code' => strtoupper((string) ($row->country_code ?? 'UNKNOWN')),
                    'source' => strtolower((string) ($row->source ?? 'manual')),
                    'email_state' => $row->email_from && filter_var($row->email_from, FILTER_VALIDATE_EMAIL) ? 'correct' : ($row->email_from ? 'incorrect' : 'missing'),
                    'phone_state' => $row->phone && strlen(preg_replace('/\D+/', '', $row->phone) ?? '') >= 7 ? 'correct' : ($row->phone ? 'incorrect' : 'missing'),
                };
                if ($rowVal === $val) {
                    $row->won_status === 'won' ? $w++ : $l++;
                }
            }
            // Laplace-smoothed log likelihood ratio
            $pWon = ($w + 1) / ($wonCount + 2);
            $pLost = ($l + 1) / ($lostCount + 2);
            $logOdds += log($pWon / $pLost) * 0.45;
        }

        $plsProb = 100.0 / (1.0 + exp(-$logOdds));
        $stageAnchor = (float) ($stage?->default_probability ?? $plsProb);
        $blended = ($plsProb * 0.65) + ($stageAnchor * 0.35);

        return round(max(5.0, min(95.0, $blended)), 1);
    }

    public function recomputeAllAutomatedProbabilities(): int
    {
        $open = CrmLead::with(['stage', 'recurringPlan'])
            ->where('active', true)
            ->where('won_status', 'pending')
            ->get();

        $updated = 0;
        foreach ($open as $lead) {
            $auto = $this->computeAutomatedProbability($lead);
            $lead->automated_probability = $auto;
            if ($lead->is_automated_probability) {
                $lead->probability = $auto;
            }
            $this->applyDerivedMetrics($lead);
            $lead->save();
            $updated++;
        }

        return $updated;
    }

    /**
     * Rule-based capacity-aware lead assignment matching team quotas and rules.
     */
    public function assignUnassignedLeads(?int $teamId = null): array
    {
        $teamsQuery = SalesTeam::with(['members' => fn ($q) => $q->where('active', true)->where('assignment_optout', false)])
            ->where('active', true)
            ->where('assignment_optout', false);
        if ($teamId) {
            $teamsQuery->where('id', $teamId);
        }
        $teams = $teamsQuery->get();

        $unassigned = CrmLead::where('active', true)
            ->where('won_status', 'pending')
            ->whereNull('user_id')
            ->when($teamId, fn ($q) => $q->where(fn ($sub) => $sub->where('team_id', $teamId)->orWhereNull('team_id')))
            ->orderByDesc('priority')
            ->orderBy('id')
            ->limit(200)
            ->get();

        $monthStart = now()->startOfMonth();
        $monthlyCounts = CrmLead::whereNotNull('user_id')
            ->where('date_open', '>=', $monthStart)
            ->selectRaw('user_id, COUNT(*) as cnt')
            ->groupBy('user_id')
            ->pluck('cnt', 'user_id')
            ->map(fn ($v) => (int) $v)
            ->all();

        $assignedCount = 0;
        $assignments = [];

        foreach ($unassigned as $lead) {
            $candidateTeams = $lead->team_id
                ? $teams->where('id', $lead->team_id)
                : $teams->filter(fn (SalesTeam $t) => $this->matchesTeamRules($t, $lead));

            if ($candidateTeams->isEmpty() && !$lead->team_id) {
                $candidateTeams = $teams;
            }

            $chosenMember = null;
            $chosenTeam = null;

            foreach ($candidateTeams as $team) {
                $eligible = $team->members
                    ->filter(fn (SalesTeamMember $m) => ($monthlyCounts[$m->user_id] ?? 0) < $m->assignment_max)
                    ->sortBy(fn (SalesTeamMember $m) => $monthlyCounts[$m->user_id] ?? 0);

                if ($eligible->isNotEmpty()) {
                    $chosenMember = $eligible->first();
                    $chosenTeam = $team;
                    break;
                }
            }

            if ($chosenMember && $chosenTeam) {
                $lead->team_id = $chosenTeam->id;
                $lead->user_id = $chosenMember->user_id;
                $lead->date_open = now();
                $lead->day_open = $this->diffDays($lead->created_at ?? now(), now());
                $lead->save();
                $this->logChatter($lead, "Auto-assigned to team {$chosenTeam->name}.", 'Rule Assignment');

                $monthlyCounts[$chosenMember->user_id] = ($monthlyCounts[$chosenMember->user_id] ?? 0) + 1;
                $assignedCount++;
                $assignments[] = ['reference' => $lead->reference, 'user_id' => $chosenMember->user_id, 'team_id' => $chosenTeam->id];
            }
        }

        return ['assigned_count' => $assignedCount, 'assignments' => $assignments];
    }

    public function analytics(array $filters = []): array
    {
        $query = CrmLead::with(['stage', 'team', 'salesperson', 'lostReason', 'recurringPlan']);
        if (!empty($filters['team_id'])) {
            $query->where('team_id', (int) $filters['team_id']);
        }
        if (!empty($filters['user_id'])) {
            $query->where('user_id', (int) $filters['user_id']);
        }
        $all = $query->get();

        $opps = $all->where('type', 'opportunity');
        $open = $opps->where('active', true)->where('won_status', 'pending');
        $won = $opps->where('won_status', 'won');
        $lost = $opps->where('won_status', 'lost');
        $decided = $won->count() + $lost->count();

        $stageFunnel = CrmStage::orderBy('sequence')->orderBy('id')->get()->map(function (CrmStage $st) use ($opps) {
            $rows = $opps->where('stage_id', $st->id)->where('active', true);
            return [
                'stage_id' => $st->id,
                'name' => $st->name,
                'is_won' => $st->is_won,
                'count' => $rows->count(),
                'expected_revenue' => round((float) $rows->sum('expected_revenue'), 2),
                'prorated_revenue' => round((float) $rows->sum('prorated_revenue'), 2),
            ];
        })->values();

        $lostReasons = $lost->groupBy(fn (CrmLead $l) => $l->lostReason?->name ?? 'Unspecified')
            ->map(fn (Collection $g, string $name) => [
                'reason' => $name,
                'count' => $g->count(),
                'expected_revenue' => round((float) $g->sum('expected_revenue'), 2),
            ])->sortByDesc('count')->values();

        $byTeam = $opps->groupBy(fn (CrmLead $l) => $l->team?->name ?? 'Unassigned Team')
            ->map(function (Collection $g, string $name) {
                $team = $g->first()?->team;
                $wonSum = (float) $g->where('won_status', 'won')->sum('expected_revenue');
                return [
                    'team' => $name,
                    'open_count' => $g->where('won_status', 'pending')->where('active', true)->count(),
                    'won_count' => $g->where('won_status', 'won')->count(),
                    'pipeline_revenue' => round((float) $g->where('won_status', 'pending')->where('active', true)->sum('expected_revenue'), 2),
                    'won_revenue' => round($wonSum, 2),
                    'invoiced_target' => (float) ($team?->invoiced_target ?? 0),
                ];
            })->values();

        $bySource = $all->groupBy(fn (CrmLead $l) => $l->source ?: 'manual')
            ->map(fn (Collection $g, string $src) => [
                'source' => $src,
                'total' => $g->count(),
                'won' => $g->where('won_status', 'won')->count(),
                'expected_revenue' => round((float) $g->sum('expected_revenue'), 2),
            ])->sortByDesc('total')->values();

        $forecastMonths = [];
        for ($i = 0; $i < 6; $i++) {
            $m = now()->startOfMonth()->addMonths($i);
            $ym = $m->format('Y-m');
            $monthRows = $open->filter(fn (CrmLead $l) => $l->date_deadline && $l->date_deadline->format('Y-m') === $ym);
            $forecastMonths[] = [
                'month' => $ym,
                'label' => $m->format('M Y'),
                'count' => $monthRows->count(),
                'expected_revenue' => round((float) $monthRows->sum('expected_revenue'), 2),
                'prorated_revenue' => round((float) $monthRows->sum('prorated_revenue'), 2),
            ];
        }

        return [
            'kpis' => [
                'total_leads_inbox' => $all->where('type', 'lead')->where('active', true)->where('won_status', 'pending')->count(),
                'open_opportunities' => $open->count(),
                'expected_pipeline' => round((float) $open->sum('expected_revenue'), 2),
                'prorated_pipeline' => round((float) $open->sum('prorated_revenue'), 2),
                'expected_mrr' => round((float) $open->sum('recurring_revenue_monthly'), 2),
                'won_count' => $won->count(),
                'won_revenue' => round((float) $won->sum('expected_revenue'), 2),
                'lost_count' => $lost->count(),
                'win_rate' => $decided > 0 ? round(($won->count() / $decided) * 100, 1) : 0.0,
                'avg_days_to_assign' => round((float) $all->where('day_open', '>', 0)->avg('day_open'), 1),
                'avg_days_to_close' => round((float) $won->where('day_close', '>', 0)->avg('day_close'), 1),
                'rotting_count' => $open->filter(fn (CrmLead $l) => $l->isRotting())->count(),
            ],
            'stage_funnel' => $stageFunnel,
            'lost_reasons' => $lostReasons,
            'by_team' => $byTeam,
            'by_source' => $bySource,
            'forecast_months' => $forecastMonths,
        ];
    }

    public function serializeLeads(Collection $leads): Collection
    {
        if ($leads->isEmpty()) {
            return collect();
        }

        $eloquentLeads = $leads instanceof \Illuminate\Database\Eloquent\Collection
            ? $leads
            : new \Illuminate\Database\Eloquent\Collection($leads->all());

        $eloquentLeads->loadMissing(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags', 'orders']);

        $leadIds = $eloquentLeads->pluck('id')->map(fn ($id) => (string) $id)->values()->all();
        $openActsByLead = Activity::where('res_model', 'crm.lead')
            ->whereIn('res_id', $leadIds)
            ->where('state', 'open')
            ->orderBy('due_date')
            ->orderByDesc('id')
            ->get()
            ->groupBy('res_id');

        return $eloquentLeads->map(
            fn (CrmLead $lead) => $this->serializeLead($lead, false, $openActsByLead->get((string) $lead->id, collect()))
        )->values();
    }

    public function serializeLead(CrmLead $lead, bool $detailed = false, ?Collection $preloadedOpenActs = null): array
    {
        $lead->loadMissing(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags']);

        $orders = $lead->relationLoaded('orders') && !$detailed
            ? $lead->orders->sortByDesc('id')->values()
            : $lead->orders()->with(['partner', 'lines'])->latest('id')->get();

        $openActs = $preloadedOpenActs ?? (
            $lead->relationLoaded('activities')
                ? $lead->activities->where('state', 'open')->sortBy('due_date')->values()
                : Activity::where('res_model', 'crm.lead')
                    ->where('res_id', (string) $lead->id)
                    ->where('state', 'open')
                    ->orderBy('due_date')
                    ->orderByDesc('id')
                    ->get()
        );
        $nextAct = $openActs->first();
        $today = now()->toDateString();

        $nextActState = 'none';
        if ($nextAct && $nextAct->due_date) {
            $due = $nextAct->due_date->toDateString();
            $nextActState = $due < $today ? 'overdue' : ($due === $today ? 'today' : 'planned');
        } elseif ($nextAct) {
            $nextActState = 'planned';
        }

        $quotations = $orders->filter(fn (SaleOrder $o) => in_array($o->state->value, ['draft', 'sent'], true));
        $confirmedSales = $orders->filter(fn (SaleOrder $o) => !in_array($o->state->value, ['draft', 'sent', 'cancel'], true));

        $payload = [
            'id' => $lead->id,
            'reference' => $lead->reference,
            'name' => $lead->name,
            'type' => $lead->type,
            'active' => $lead->active,
            'priority' => $lead->priority,
            'won_status' => $lead->won_status,
            'stage_id' => $lead->stage_id,
            'stage_name' => $lead->stage?->name ?? 'New',
            'stage_is_won' => (bool) ($lead->stage?->is_won ?? false),
            'user_id' => $lead->user_id,
            'salesperson_name' => $lead->salesperson?->name,
            'team_id' => $lead->team_id,
            'team_name' => $lead->team?->name,
            'partner_id' => $lead->partner_id,
            'partner_name_resolved' => $lead->partner?->name ?? $lead->partner_name ?? $lead->contact_name,
            'lost_reason_id' => $lead->lost_reason_id,
            'lost_reason_name' => $lead->lostReason?->name,
            'lost_feedback' => $lead->lost_feedback,
            'recurring_plan_id' => $lead->recurring_plan_id,
            'recurring_plan_name' => $lead->recurringPlan?->name,
            'expected_revenue' => $lead->expected_revenue,
            'prorated_revenue' => $lead->prorated_revenue,
            'recurring_revenue' => $lead->recurring_revenue,
            'recurring_revenue_monthly' => $lead->recurring_revenue_monthly,
            'recurring_revenue_monthly_prorated' => $lead->recurring_revenue_monthly_prorated,
            'probability' => $lead->probability,
            'automated_probability' => $lead->automated_probability,
            'is_automated_probability' => $lead->is_automated_probability,
            'contact_name' => $lead->contact_name,
            'partner_name' => $lead->partner_name,
            'job_position' => $lead->job_position,
            'email_from' => $lead->email_from,
            'email_state' => $lead->emailState(),
            'phone' => $lead->phone,
            'phone_state' => $lead->phoneState(),
            'website' => $lead->website,
            'street' => $lead->street,
            'city' => $lead->city,
            'zip' => $lead->zip,
            'country_code' => $lead->country_code,
            'referred' => $lead->referred,
            'telegram_chat_id' => $lead->telegram_chat_id,
            'telegram_username' => $lead->telegram_username,
            'description' => $lead->description,
            'source' => $lead->source,
            'utm_campaign' => $lead->utm_campaign,
            'utm_medium' => $lead->utm_medium,
            'utm_source' => $lead->utm_source,
            'date_deadline' => $lead->date_deadline?->toDateString(),
            'date_open' => $lead->date_open?->toIso8601String(),
            'date_closed' => $lead->date_closed?->toIso8601String(),
            'date_conversion' => $lead->date_conversion?->toIso8601String(),
            'date_last_stage_update' => $lead->date_last_stage_update?->toIso8601String(),
            'day_open' => $lead->day_open,
            'day_close' => $lead->day_close,
            'days_in_stage' => $lead->daysInStage(),
            'is_rotting' => $lead->isRotting(),
            'tags' => $lead->tags->map(fn (CrmTag $t) => ['id' => $t->id, 'name' => $t->name, 'color' => $t->color])->values(),
            'quotation_count' => $quotations->count(),
            'sale_order_count' => $confirmedSales->count(),
            'sale_amount_total' => round((float) $confirmedSales->sum('amount_total'), 2),
            'open_activity_count' => $openActs->count(),
            'next_activity_date' => $nextAct?->due_date?->toDateString(),
            'next_activity_summary' => $nextAct?->summary,
            'next_activity_state' => $nextActState,
            'created_at' => $lead->created_at?->toIso8601String(),
            'updated_at' => $lead->updated_at?->toIso8601String(),
        ];

        if ($detailed) {
            $dups = $this->findDuplicates($lead);
            $payload['duplicate_count'] = $dups->count();
            $payload['duplicates'] = $dups->map(fn (CrmLead $d) => [
                'id' => $d->id,
                'reference' => $d->reference,
                'name' => $d->name,
                'type' => $d->type,
                'stage_name' => $d->stage?->name,
                'email_from' => $d->email_from,
                'phone' => $d->phone,
                'expected_revenue' => $d->expected_revenue,
                'won_status' => $d->won_status,
            ])->values();
            $payload['orders'] = $orders->map(fn (SaleOrder $o) => [
                'id' => $o->id,
                'name' => $o->name,
                'state' => $o->state->value,
                'amount_total' => $o->amount_total,
                'payment_state' => $o->payment_state,
                'date_order' => ($o->date_order ?? $o->created_at)?->toIso8601String(),
            ])->values();
            $payload['messages'] = $lead->messages()->get()->values();
        }

        return $payload;
    }

    private function applyDerivedMetrics(CrmLead $lead): void
    {
        $prob = max(0.0, min(100.0, (float) $lead->probability));
        $lead->prorated_revenue = round(((float) $lead->expected_revenue) * ($prob / 100.0), 2);

        $months = 1;
        if ($lead->recurring_plan_id) {
            $plan = $lead->relationLoaded('recurringPlan')
                ? $lead->recurringPlan
                : CrmRecurringPlan::find($lead->recurring_plan_id);
            if ($plan && $plan->number_of_months > 0) {
                $months = $plan->number_of_months;
            }
        }
        $mrr = $months > 0 ? round(((float) $lead->recurring_revenue) / $months, 2) : 0.0;
        $lead->recurring_revenue_monthly = $mrr;
        $lead->recurring_revenue_monthly_prorated = round($mrr * ($prob / 100.0), 2);
    }

    private function findOrCreatePartnerForLead(CrmLead $lead): Partner
    {
        $email = $this->nullableCleanEmail($lead->email_from);
        if ($email) {
            $existing = Partner::where('email', $email)->first();
            if ($existing) {
                return $existing;
            }
        }

        return Partner::create([
            'name' => $lead->contact_name ?: $lead->partner_name ?: $lead->name,
            'email' => $email,
            'phone' => $lead->phone,
            'country_code' => $lead->country_code ?: 'US',
            'city' => $lead->city,
            'street' => $lead->street,
            'zip' => $lead->zip,
            'segment' => 'vip',
            'partner_type' => 'customer',
            'is_company' => (bool) ($lead->partner_name && !$lead->contact_name),
            'telegram_chat_id' => $lead->telegram_chat_id,
            'telegram_username' => $lead->telegram_username,
        ]);
    }

    private function matchesTeamRules(SalesTeam $team, CrmLead $lead): bool
    {
        $rules = $team->assignment_rules;
        if (!is_array($rules) || empty($rules)) {
            return true;
        }
        if (!empty($rules['country_codes']) && is_array($rules['country_codes'])) {
            $allowed = array_map('strtoupper', array_map('strval', $rules['country_codes']));
            if (!$lead->country_code || !in_array(strtoupper($lead->country_code), $allowed, true)) {
                return false;
            }
        }
        if (!empty($rules['sources']) && is_array($rules['sources'])) {
            $allowed = array_map('strtolower', array_map('strval', $rules['sources']));
            if (!in_array(strtolower((string) $lead->source), $allowed, true)) {
                return false;
            }
        }
        if (isset($rules['min_revenue']) && (float) $lead->expected_revenue < (float) $rules['min_revenue']) {
            return false;
        }

        return true;
    }

    public static function syncOrderLifecycle(
        SaleOrder $order,
        string $subject,
        string $body,
        bool $syncExpectedRevenue = false
    ): void {
        if (!$order->opportunity_id) {
            return;
        }
        $lead = CrmLead::find($order->opportunity_id);
        if (!$lead) {
            return;
        }
        if ($syncExpectedRevenue && (float) $order->amount_untaxed > (float) $lead->expected_revenue) {
            $lead->expected_revenue = round((float) $order->amount_untaxed, 2);
            $lead->prorated_revenue = round($lead->expected_revenue * ($lead->probability / 100.0), 2);
            $lead->save();
        }
        MailMessage::create([
            'model' => 'crm.lead',
            'res_id' => $lead->id,
            'channel' => 'chatter',
            'recipient' => $lead->email_from ?? 'internal',
            'subject' => $subject,
            'body' => $body,
            'status' => 'logged',
        ]);
        RedisStore::publishEvent('crm.lead.updated', [
            'reference' => $lead->reference,
            'lead_id' => $lead->id,
            'won_status' => $lead->won_status,
            'stage_id' => $lead->stage_id,
        ]);
    }

    private function logChatter(CrmLead $lead, string $body, string $subject = 'CRM Log'): void
    {
        MailMessage::create([
            'model' => 'crm.lead',
            'res_id' => $lead->id,
            'channel' => 'chatter',
            'recipient' => $lead->email_from ?? 'internal',
            'subject' => $subject,
            'body' => $body,
            'status' => 'logged',
        ]);
    }

    private function broadcastLeadEvent(string $type, CrmLead $lead): void
    {
        RedisStore::publishEvent($type, [
            'reference' => $lead->reference,
            'lead_id' => $lead->id,
            'won_status' => $lead->won_status,
            'stage_id' => $lead->stage_id,
        ]);
    }

    private function diffDays(Carbon $from, Carbon $to): float
    {
        return round(max(0.0, $from->diffInHours($to) / 24.0), 2);
    }

    private function cleanText(string $value, int $maxLen): string
    {
        $stripped = trim(preg_replace('/\s+/', ' ', strip_tags($value)) ?? '');
        return mb_substr($stripped, 0, $maxLen);
    }

    private function nullableCleanText(mixed $value, int $maxLen): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $clean = $this->cleanText($value, $maxLen);
        return $clean === '' ? null : $clean;
    }

    private function nullableCleanEmail(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $clean = strtolower(trim(str_replace(["\r", "\n"], '', $value)));
        if ($clean === '' || filter_var($clean, FILTER_VALIDATE_EMAIL) === false) {
            return null;
        }
        return mb_substr($clean, 0, 160);
    }

    private function nullableSafeUrl(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $trimmed = trim(str_replace(["\r", "\n"], '', $value));
        if ($trimmed === '') {
            return null;
        }
        if (!preg_match('/^https?:\/\//i', $trimmed)) {
            $trimmed = 'https://' . ltrim($trimmed, '/:');
        }
        if (filter_var($trimmed, FILTER_VALIDATE_URL) === false) {
            return null;
        }
        $scheme = strtolower((string) parse_url($trimmed, PHP_URL_SCHEME));
        if (!in_array($scheme, ['http', 'https'], true)) {
            return null;
        }
        return mb_substr($trimmed, 0, 255);
    }

    private function nullableCountry(mixed $value): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $clean = strtoupper(preg_replace('/[^A-Za-z]/', '', $value) ?? '');
        return $clean === '' ? null : mb_substr($clean, 0, 8);
    }
}
