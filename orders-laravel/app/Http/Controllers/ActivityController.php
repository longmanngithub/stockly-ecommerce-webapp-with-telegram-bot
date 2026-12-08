<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ActivityController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $canCrm = !$actor || $actor->hasPermission('crm.read');
        $canOrders = !$actor || $actor->hasPermission('orders.read');

        $query = Activity::with('assignee')->latest('id');
        if ($model = $request->query('res_model')) {
            if ($model === 'crm.lead' && !$canCrm) {
                return response()->json(['error' => 'forbidden', 'message' => 'Missing crm.read permission.'], 403);
            }
            if ($model !== 'crm.lead' && !$canOrders) {
                return response()->json(['error' => 'forbidden', 'message' => 'Missing orders.read permission.'], 403);
            }
            $query->where('res_model', $model);
        } else {
            $allowedModels = [];
            if ($canCrm) $allowedModels[] = 'crm.lead';
            if ($canOrders) {
                $allowedModels[] = 'sale.order';
                $allowedModels[] = 'purchase.order';
            }
            $query->whereIn('res_model', $allowedModels ?: ['__none__']);
        }
        if ($resId = $request->query('res_id')) {
            $query->where('res_id', (string) $resId);
        }
        if ($state = $request->query('state')) {
            if (in_array($state, ['open', 'done'], true)) {
                $query->where('state', $state);
            }
        }
        if ($request->boolean('mine') && ($actor = $request->attributes->get('auth_user'))) {
            $query->where('assigned_to_id', $actor->id);
        }

        $items = $query->limit(50)->get()->map(fn (Activity $a) => [
            'id' => $a->id,
            'res_model' => $a->res_model,
            'res_id' => $a->res_id,
            'activity_type' => $a->activity_type,
            'summary' => $a->summary,
            'note' => $a->note,
            'due_date' => $a->due_date?->toDateString(),
            'assigned_to_id' => $a->assigned_to_id,
            'assigned_to_name' => $a->assignee?->name,
            'state' => $a->state,
            'completed_at' => $a->completed_at?->toIso8601String(),
        ]);

        return response()->json(['data' => $items]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'res_model' => ['required', 'string', 'in:crm.lead,sale.order,purchase.order'],
            'res_id' => ['required', 'string', 'max:64'],
            'activity_type' => ['required', 'string', 'in:call,email,meeting,todo'],
            'summary' => ['required', 'string', 'max:160'],
            'note' => ['nullable', 'string', 'max:1000'],
            'due_date' => ['nullable', 'date'],
        ]);

        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $reqPerm = $data['res_model'] === 'crm.lead' ? 'crm.write' : 'orders.write';
        if ($actor && !$actor->hasPermission($reqPerm)) {
            return response()->json(['error' => 'forbidden', 'message' => "Missing {$reqPerm} permission."], 403);
        }
        $act = Activity::create([
            'res_model' => $data['res_model'],
            'res_id' => $data['res_id'],
            'activity_type' => $data['activity_type'],
            'summary' => $data['summary'],
            'note' => $data['note'] ?? null,
            'due_date' => $data['due_date'] ?? now()->addDays(2)->toDateString(),
            'assigned_to_id' => $actor?->id,
            'state' => 'open',
        ]);

        return response()->json($act, 201);
    }

    public function complete(int $id, Request $request): JsonResponse
    {
        $act = Activity::findOrFail($id);
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $reqPerm = $act->res_model === 'crm.lead' ? 'crm.write' : 'orders.write';
        if ($actor && !$actor->hasPermission($reqPerm)) {
            return response()->json(['error' => 'forbidden', 'message' => "Missing {$reqPerm} permission."], 403);
        }

        $act->state = 'done';
        $act->completed_at = now();
        $act->save();

        return response()->json($act);
    }
}
