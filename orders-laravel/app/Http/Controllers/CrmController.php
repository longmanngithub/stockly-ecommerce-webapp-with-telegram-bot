<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreOrderRequest;
use App\Models\CrmActivityPlan;
use App\Models\CrmLead;
use App\Models\CrmLostReason;
use App\Models\CrmRecurringPlan;
use App\Models\CrmStage;
use App\Models\CrmTag;
use App\Models\PlatformSetting;
use App\Models\SalesTeam;
use App\Models\User;
use App\Services\CrmService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CrmController extends Controller
{
    public function publicCapture(Request $request, CrmService $crm): JsonResponse
    {
        $raw = $request->all();

        // Silent honeypot drop: bots fill hidden company_website_hp
        if (!empty($raw['company_website_hp'])) {
            return response()->json(['reference' => 'CRM00000', 'status' => 'received'], 201);
        }

        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));
        $isInternal = $configuredSecret !== '' && $providedSecret !== '' && hash_equals($configuredSecret, $providedSecret);

        $data = $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:200'],
            'contact_name' => ['required', 'string', 'min:2', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:160'],
            'email_from' => [$isInternal ? 'nullable' : 'required', 'nullable', 'email', 'max:160'],
            'phone' => ['nullable', 'string', 'max:40'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'description' => ['nullable', 'string', 'max:2000'],
            'expected_revenue' => ['nullable', 'numeric', 'min:0', 'max:10000000'],
            'utm_source' => ['nullable', 'string', 'max:80'],
            'utm_medium' => ['nullable', 'string', 'max:80'],
            'utm_campaign' => ['nullable', 'string', 'max:80'],
            'telegram_chat_id' => ['nullable', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
            'source' => ['nullable', 'string', 'max:32'],
        ]);

        // Only authenticated internal callers (e.g. bot-telegram) can submit source=telegram
        $source = ($isInternal && ($data['source'] ?? '') === 'telegram') ? 'telegram' : 'web';

        $lead = $crm->createLead([
            'name' => $data['name'],
            'contact_name' => $data['contact_name'],
            'partner_name' => $data['partner_name'] ?? null,
            'email_from' => $data['email_from'] ?? null,
            'phone' => $data['phone'] ?? null,
            'country_code' => $data['country_code'] ?? null,
            'description' => $data['description'] ?? null,
            'expected_revenue' => $data['expected_revenue'] ?? 0,
            'utm_source' => $data['utm_source'] ?? ($source === 'telegram' ? 'telegram_bot' : 'storefront'),
            'utm_medium' => $data['utm_medium'] ?? null,
            'utm_campaign' => $data['utm_campaign'] ?? null,
            'telegram_chat_id' => $isInternal ? ($data['telegram_chat_id'] ?? null) : null,
            'telegram_username' => $isInternal ? ($data['telegram_username'] ?? null) : null,
            'source' => $source,
            'type' => 'lead',
            'force_lead' => true,
            'user_id' => null,
        ], null, $request);

        return response()->json([
            'reference' => $lead->reference,
            'status' => 'received',
        ], 201);
    }

    public function meta(): JsonResponse
    {
        $settings = PlatformSetting::current();
        $stages = CrmStage::withCount('leads')->orderBy('sequence')->orderBy('id')->get();
        $reasons = CrmLostReason::orderBy('id')->get();
        $plans = CrmRecurringPlan::orderBy('sequence')->orderBy('id')->get();
        $tags = CrmTag::orderBy('name')->get();
        $activityPlans = CrmActivityPlan::orderBy('id')->get();
        $teams = SalesTeam::with(['leader:id,name', 'members.user:id,name,email'])->orderBy('id')->get();
        $salespeople = User::where('is_active', true)
            ->where('role', '!=', 'customer')
            ->orderBy('name')
            ->get(['id', 'name', 'email', 'role']);

        return response()->json([
            'stages' => $stages,
            'lost_reasons' => $reasons,
            'recurring_plans' => $plans,
            'tags' => $tags,
            'activity_plans' => $activityPlans,
            'teams' => $teams,
            'salespeople' => $salespeople,
            'settings' => [
                'crm_use_leads' => (bool) $settings->crm_use_leads,
                'crm_use_recurring_revenues' => (bool) $settings->crm_use_recurring_revenues,
                'crm_predictive_scoring' => (bool) $settings->crm_predictive_scoring,
                'crm_auto_assign' => (bool) $settings->crm_auto_assign,
            ],
        ]);
    }

    public function index(Request $request, CrmService $crm): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $query = CrmLead::with(['stage', 'salesperson', 'team', 'partner', 'lostReason', 'recurringPlan', 'tags'])
            ->orderByDesc('priority')
            ->orderByDesc('id');

        if ($type = $request->query('type')) {
            if (in_array($type, ['lead', 'opportunity'], true)) {
                $query->where('type', $type);
            }
        }

        if ($wonStatus = $request->query('won_status')) {
            if (in_array($wonStatus, ['pending', 'won', 'lost'], true)) {
                $query->where('won_status', $wonStatus);
            }
        }

        $activeParam = $request->query('active', '1');
        if ($activeParam === '1' || $activeParam === 'true') {
            $query->where('active', true);
        } elseif ($activeParam === '0' || $activeParam === 'false') {
            $query->where('active', false);
        }

        if ($stageId = $request->query('stage_id')) {
            $query->where('stage_id', (int) $stageId);
        }
        if ($teamId = $request->query('team_id')) {
            $query->where('team_id', (int) $teamId);
        }
        if ($userId = $request->query('user_id')) {
            $query->where('user_id', (int) $userId);
        }
        if ($partnerId = $request->query('partner_id')) {
            $query->where('partner_id', (int) $partnerId);
        }
        if ($priority = $request->query('priority')) {
            $query->where('priority', '>=', (int) $priority);
        }
        if ($tagId = $request->query('tag_id')) {
            $query->whereHas('tags', fn ($q) => $q->where('crm_tags.id', (int) $tagId));
        }
        if ($request->boolean('mine') && $actor) {
            $query->where('user_id', $actor->id);
        }
        if ($request->boolean('unassigned')) {
            $query->whereNull('user_id');
        }
        if ($search = trim((string) $request->query('search', ''))) {
            $search = mb_substr($search, 0, 120);
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search);
            $query->where(function ($q) use ($escaped) {
                $q->where('name', 'like', "%{$escaped}%")
                    ->orWhere('reference', 'like', "%{$escaped}%")
                    ->orWhere('contact_name', 'like', "%{$escaped}%")
                    ->orWhere('partner_name', 'like', "%{$escaped}%")
                    ->orWhere('email_from', 'like', "%{$escaped}%");
            });
        }

        $rottingOnly = $request->boolean('rotting');
        if ($request->query('per_page') === 'all' || $rottingOnly) {
            $items = $query->limit(500)->get();
            if ($rottingOnly) {
                $items = $items->filter(fn (CrmLead $l) => $l->isRotting())->values();
            }
            return response()->json([
                'data' => $items->map(fn (CrmLead $l) => $crm->serializeLead($l))->values(),
                'meta' => [
                    'page' => 1,
                    'per_page' => $items->count(),
                    'total' => $items->count(),
                    'total_pages' => 1,
                    'has_more' => false,
                ],
            ]);
        }

        $perPage = min(100, max(5, (int) ($request->query('per_page', 50))));
        $paginator = $query->paginate($perPage);

        return response()->json([
            'data' => collect($paginator->items())->map(fn (CrmLead $l) => $crm->serializeLead($l))->values(),
            'meta' => [
                'page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'total_pages' => $paginator->lastPage(),
                'has_more' => $paginator->hasMorePages(),
            ],
        ]);
    }

    public function store(Request $request, CrmService $crm): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:200'],
            'type' => ['nullable', 'string', 'in:lead,opportunity'],
            'priority' => ['nullable', 'integer', 'min:0', 'max:3'],
            'stage_id' => ['nullable', 'integer', 'exists:crm_stages,id'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'recurring_plan_id' => ['nullable', 'integer', 'exists:crm_recurring_plans,id'],
            'expected_revenue' => ['nullable', 'numeric', 'min:0'],
            'recurring_revenue' => ['nullable', 'numeric', 'min:0'],
            'probability' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:160'],
            'job_position' => ['nullable', 'string', 'max:120'],
            'email_from' => ['nullable', 'email', 'max:160'],
            'phone' => ['nullable', 'string', 'max:40'],
            'website' => ['nullable', 'string', 'max:255'],
            'street' => ['nullable', 'string', 'max:160'],
            'city' => ['nullable', 'string', 'max:80'],
            'zip' => ['nullable', 'string', 'max:24'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'referred' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:4000'],
            'source' => ['nullable', 'string', 'in:manual,web,telegram,email,referral'],
            'utm_campaign' => ['nullable', 'string', 'max:80'],
            'utm_medium' => ['nullable', 'string', 'max:80'],
            'utm_source' => ['nullable', 'string', 'max:80'],
            'date_deadline' => ['nullable', 'date'],
            'tag_ids' => ['nullable', 'array'],
            'tag_ids.*' => ['integer', 'exists:crm_tags,id'],
        ]);

        $lead = $crm->createLead($data, $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($lead, true), 201);
    }

    public function show(int $id, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);

        return response()->json($crm->serializeLead($lead, true));
    }

    public function update(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with('stage')->findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:200'],
            'priority' => ['nullable', 'integer', 'min:0', 'max:3'],
            'stage_id' => ['nullable', 'integer', 'exists:crm_stages,id'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'recurring_plan_id' => ['nullable', 'integer', 'exists:crm_recurring_plans,id'],
            'expected_revenue' => ['nullable', 'numeric', 'min:0'],
            'recurring_revenue' => ['nullable', 'numeric', 'min:0'],
            'probability' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:160'],
            'job_position' => ['nullable', 'string', 'max:120'],
            'email_from' => ['nullable', 'email', 'max:160'],
            'phone' => ['nullable', 'string', 'max:40'],
            'website' => ['nullable', 'string', 'max:255'],
            'street' => ['nullable', 'string', 'max:160'],
            'city' => ['nullable', 'string', 'max:80'],
            'zip' => ['nullable', 'string', 'max:24'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'referred' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:4000'],
            'utm_campaign' => ['nullable', 'string', 'max:80'],
            'utm_medium' => ['nullable', 'string', 'max:80'],
            'utm_source' => ['nullable', 'string', 'max:80'],
            'date_deadline' => ['nullable', 'date'],
            'active' => ['nullable', 'boolean'],
            'tag_ids' => ['nullable', 'array'],
            'tag_ids.*' => ['integer', 'exists:crm_tags,id'],
        ]);

        $updated = $crm->updateLead($lead, $data, $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function destroy(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);
        $updated = $crm->updateLead($lead, ['active' => false], $request->attributes->get('auth_user'), $request);

        return response()->json(['archived' => true, 'id' => $updated->id]);
    }

    public function moveStage(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with('stage')->findOrFail($id);
        $data = $request->validate(['stage_id' => ['required', 'integer', 'exists:crm_stages,id']]);
        $updated = $crm->moveStage($lead, (int) $data['stage_id'], $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function markWon(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with(['partner', 'stage'])->findOrFail($id);
        $updated = $crm->markWon($lead, $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function markLost(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);
        $data = $request->validate([
            'lost_reason_id' => ['nullable', 'integer', 'exists:crm_lost_reasons,id'],
            'lost_feedback' => ['nullable', 'string', 'max:1000'],
        ]);
        $updated = $crm->markLost(
            $lead,
            isset($data['lost_reason_id']) ? (int) $data['lost_reason_id'] : null,
            $data['lost_feedback'] ?? null,
            $request->attributes->get('auth_user'),
            $request
        );

        return response()->json($crm->serializeLead($updated, true));
    }

    public function restore(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with('stage')->findOrFail($id);
        $updated = $crm->restore($lead, $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function convert(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);
        $data = $request->validate([
            'action' => ['nullable', 'string', 'in:convert,merge'],
            'partner_action' => ['nullable', 'string', 'in:create,exist,nothing'],
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
            'duplicated_lead_ids' => ['nullable', 'array'],
            'duplicated_lead_ids.*' => ['integer', 'exists:crm_leads,id'],
            'target_lead_id' => ['nullable', 'integer', 'exists:crm_leads,id'],
        ]);

        $updated = $crm->convertToOpportunity($lead, $data, $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function duplicates(int $id, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);
        $dups = $crm->findDuplicates($lead);

        return response()->json([
            'data' => $dups->map(fn (CrmLead $d) => $crm->serializeLead($d))->values(),
        ]);
    }

    public function merge(Request $request, CrmService $crm): JsonResponse
    {
        $data = $request->validate([
            'lead_ids' => ['required', 'array', 'min:2', 'max:20'],
            'lead_ids.*' => ['integer', 'exists:crm_leads,id'],
            'target_id' => ['nullable', 'integer', 'exists:crm_leads,id'],
        ]);

        $survivor = $crm->mergeLeads(
            $data['lead_ids'],
            $data['target_id'] ?? null,
            $request->attributes->get('auth_user'),
            $request
        );

        return response()->json($crm->serializeLead($survivor, true));
    }

    public function createQuotation(int $id, StoreOrderRequest $request, CrmService $crm): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        if ($actor && !$actor->hasPermission('orders.write')) {
            return response()->json([
                'error' => 'forbidden',
                'message' => 'Missing required permission: orders.write',
            ], 403);
        }

        $lead = CrmLead::findOrFail($id);
        $order = $crm->createQuotation(
            $lead,
            $request->validated(),
            $actor,
            $request->attributes->get('request_id')
        );

        return response()->json([
            'order_id' => $order->id,
            'order_name' => $order->name,
            'amount_total' => $order->amount_total,
            'opportunity' => $crm->serializeLead($lead->fresh(), true),
        ], 201);
    }

    public function launchActivityPlan(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::findOrFail($id);
        $data = $request->validate(['plan_id' => ['required', 'integer', 'exists:crm_activity_plans,id']]);
        $created = $crm->launchActivityPlan($lead, (int) $data['plan_id'], $request->attributes->get('auth_user'));

        return response()->json(['created' => count($created), 'activities' => $created], 201);
    }

    public function addNote(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with('partner')->findOrFail($id);
        $data = $request->validate([
            'body' => ['required', 'string', 'max:2000'],
            'channel' => ['nullable', 'string', 'in:note,email'],
            'subject' => ['nullable', 'string', 'max:160'],
        ]);

        $msg = $crm->postNote(
            $lead,
            $data['body'],
            $data['channel'] ?? 'note',
            $data['subject'] ?? null,
            $request->attributes->get('auth_user')
        );

        return response()->json($msg, 201);
    }

    public function recomputeProbability(int $id, Request $request, CrmService $crm): JsonResponse
    {
        $lead = CrmLead::with('stage')->findOrFail($id);
        $auto = $crm->computeAutomatedProbability($lead);
        $lead->automated_probability = $auto;
        $lead->is_automated_probability = true;
        $updated = $crm->updateLead($lead, ['probability' => $auto], $request->attributes->get('auth_user'), $request);

        return response()->json($crm->serializeLead($updated, true));
    }

    public function analytics(Request $request, CrmService $crm): JsonResponse
    {
        return response()->json($crm->analytics($request->only(['team_id', 'user_id'])));
    }

    public function assignTeamLeads(int $id, CrmService $crm): JsonResponse
    {
        SalesTeam::findOrFail($id);

        return response()->json($crm->assignUnassignedLeads($id));
    }
}
