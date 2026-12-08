<?php

namespace App\Http\Controllers;

use App\Models\CrmActivityPlan;
use App\Models\CrmLead;
use App\Models\CrmLostReason;
use App\Models\CrmRecurringPlan;
use App\Models\CrmStage;
use App\Models\CrmTag;
use App\Models\PlatformSetting;
use App\Models\SalesTeam;
use App\Models\SalesTeamMember;
use App\Services\AuditLogger;
use App\Services\CrmService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CrmConfigController extends Controller
{
    public function listStages(): JsonResponse
    {
        return response()->json(['data' => CrmStage::withCount('leads')->orderBy('sequence')->orderBy('id')->get()]);
    }

    public function storeStage(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'sequence' => ['nullable', 'integer', 'min:0', 'max:999'],
            'is_won' => ['nullable', 'boolean'],
            'fold' => ['nullable', 'boolean'],
            'rotting_threshold_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'default_probability' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'requirements' => ['nullable', 'string', 'max:1000'],
            'team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
        ]);

        $stage = CrmStage::create([
            'name' => $data['name'],
            'sequence' => $data['sequence'] ?? ((int) CrmStage::max('sequence') + 1),
            'is_won' => (bool) ($data['is_won'] ?? false),
            'fold' => (bool) ($data['fold'] ?? false),
            'rotting_threshold_days' => (int) ($data['rotting_threshold_days'] ?? 0),
            'default_probability' => $data['default_probability'] ?? (($data['is_won'] ?? false) ? 100 : 25),
            'requirements' => $data['requirements'] ?? null,
            'team_id' => $data['team_id'] ?? null,
        ]);

        return response()->json($stage, 201);
    }

    public function updateStage(int $id, Request $request): JsonResponse
    {
        $stage = CrmStage::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'sequence' => ['nullable', 'integer', 'min:0', 'max:999'],
            'is_won' => ['nullable', 'boolean'],
            'fold' => ['nullable', 'boolean'],
            'rotting_threshold_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'default_probability' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'requirements' => ['nullable', 'string', 'max:1000'],
            'team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
        ]);
        $stage->update($data);

        if (array_key_exists('is_won', $data) && $stage->is_won) {
            CrmLead::where('stage_id', $stage->id)->update([
                'won_status' => 'won',
                'probability' => 100,
                'automated_probability' => 100,
            ]);
        }

        return response()->json($stage->fresh());
    }

    public function deleteStage(int $id): JsonResponse
    {
        $stage = CrmStage::findOrFail($id);
        if (CrmLead::where('stage_id', $stage->id)->exists()) {
            return response()->json(['error' => 'stage_in_use', 'message' => 'Move or archive leads in this stage before deleting it.'], 422);
        }
        $stage->delete();

        return response()->json(['deleted' => true, 'id' => $id]);
    }

    public function listLostReasons(): JsonResponse
    {
        return response()->json(['data' => CrmLostReason::orderBy('id')->get()]);
    }

    public function storeLostReason(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:160']]);
        return response()->json(CrmLostReason::create($data + ['active' => true]), 201);
    }

    public function updateLostReason(int $id, Request $request): JsonResponse
    {
        $reason = CrmLostReason::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:160'],
            'active' => ['nullable', 'boolean'],
        ]);
        $reason->update($data);
        return response()->json($reason->fresh());
    }

    public function deleteLostReason(int $id): JsonResponse
    {
        $reason = CrmLostReason::findOrFail($id);
        $reason->active = false;
        $reason->save();
        return response()->json(['archived' => true, 'id' => $id]);
    }

    public function listRecurringPlans(): JsonResponse
    {
        return response()->json(['data' => CrmRecurringPlan::orderBy('sequence')->orderBy('id')->get()]);
    }

    public function storeRecurringPlan(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'number_of_months' => ['required', 'integer', 'min:1', 'max:240'],
            'sequence' => ['nullable', 'integer', 'min:0'],
        ]);
        return response()->json(CrmRecurringPlan::create($data + ['active' => true]), 201);
    }

    public function updateRecurringPlan(int $id, Request $request): JsonResponse
    {
        $plan = CrmRecurringPlan::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'number_of_months' => ['sometimes', 'integer', 'min:1', 'max:240'],
            'sequence' => ['nullable', 'integer', 'min:0'],
            'active' => ['nullable', 'boolean'],
        ]);
        $plan->update($data);
        return response()->json($plan->fresh());
    }

    public function deleteRecurringPlan(int $id): JsonResponse
    {
        $plan = CrmRecurringPlan::findOrFail($id);
        $plan->active = false;
        $plan->save();
        return response()->json(['archived' => true, 'id' => $id]);
    }

    public function listTags(): JsonResponse
    {
        return response()->json(['data' => CrmTag::orderBy('name')->get()]);
    }

    public function storeTag(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'color' => ['nullable', 'string', 'max:24'],
        ]);
        $tag = CrmTag::firstOrCreate(
            ['name' => trim($data['name'])],
            ['color' => $data['color'] ?? '#595959']
        );
        return response()->json($tag, 201);
    }

    public function deleteTag(int $id): JsonResponse
    {
        $tag = CrmTag::findOrFail($id);
        $tag->delete();
        return response()->json(['deleted' => true, 'id' => $id]);
    }

    public function listActivityPlans(): JsonResponse
    {
        return response()->json(['data' => CrmActivityPlan::orderBy('id')->get()]);
    }

    public function storeActivityPlan(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'steps' => ['required', 'array', 'min:1', 'max:12'],
            'steps.*.activity_type' => ['required', 'string', 'in:call,email,meeting,todo'],
            'steps.*.summary' => ['required', 'string', 'max:160'],
            'steps.*.delay_days' => ['required', 'integer', 'min:0', 'max:90'],
        ]);
        $plan = CrmActivityPlan::create($data + ['active' => true]);
        return response()->json($plan, 201);
    }

    public function updateTeam(int $id, Request $request): JsonResponse
    {
        $team = SalesTeam::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'leader_id' => ['nullable', 'integer', 'exists:users,id'],
            'invoiced_target' => ['nullable', 'numeric', 'min:0'],
            'use_leads' => ['nullable', 'boolean'],
            'use_opportunities' => ['nullable', 'boolean'],
            'assignment_optout' => ['nullable', 'boolean'],
            'alias_email' => ['nullable', 'email', 'max:160'],
            'assignment_rules' => ['nullable', 'array'],
            'members' => ['nullable', 'array'],
            'members.*.user_id' => ['required_with:members', 'integer', 'exists:users,id'],
            'members.*.assignment_max' => ['nullable', 'integer', 'min:1', 'max:500'],
            'members.*.assignment_optout' => ['nullable', 'boolean'],
        ]);

        $members = $data['members'] ?? null;
        unset($data['members']);
        $team->update($data);

        if (is_array($members)) {
            $keepIds = [];
            foreach ($members as $m) {
                $uid = (int) $m['user_id'];
                $keepIds[] = $uid;
                SalesTeamMember::updateOrCreate(
                    ['sales_team_id' => $team->id, 'user_id' => $uid],
                    [
                        'assignment_max' => (int) ($m['assignment_max'] ?? 30),
                        'assignment_optout' => (bool) ($m['assignment_optout'] ?? false),
                        'active' => true,
                    ]
                );
            }
            SalesTeamMember::where('sales_team_id', $team->id)->whereNotIn('user_id', $keepIds)->delete();
        }

        return response()->json($team->fresh(['leader:id,name', 'members.user:id,name,email']));
    }

    public function updateSettings(Request $request, CrmService $crm): JsonResponse
    {
        $data = $request->validate([
            'crm_use_leads' => ['nullable', 'boolean'],
            'crm_use_recurring_revenues' => ['nullable', 'boolean'],
            'crm_predictive_scoring' => ['nullable', 'boolean'],
            'crm_auto_assign' => ['nullable', 'boolean'],
            'recompute_pls' => ['nullable', 'boolean'],
        ]);

        $recompute = (bool) ($data['recompute_pls'] ?? false);
        unset($data['recompute_pls']);

        $settings = PlatformSetting::current();
        $settings->fill($data);
        $settings->save();
        PlatformSetting::invalidateCache();

        $recomputedCount = $recompute ? $crm->recomputeAllAutomatedProbabilities() : 0;

        AuditLogger::record('crm.settings_updated', 'platform_setting', (string) $settings->id, array_keys($data), $request->attributes->get('auth_user'), $request);

        return response()->json([
            'settings' => [
                'crm_use_leads' => (bool) $settings->crm_use_leads,
                'crm_use_recurring_revenues' => (bool) $settings->crm_use_recurring_revenues,
                'crm_predictive_scoring' => (bool) $settings->crm_predictive_scoring,
                'crm_auto_assign' => (bool) $settings->crm_auto_assign,
            ],
            'recomputed_leads' => $recomputedCount,
        ]);
    }
}
