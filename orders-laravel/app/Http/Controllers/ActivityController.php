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
        $query = Activity::with('assignee')->latest('id');
        if ($model = $request->query('res_model')) {
            $query->where('res_model', $model);
        }
        if ($resId = $request->query('res_id')) {
            $query->where('res_id', (string) $resId);
        }

        $items = $query->limit(50)->get()->map(fn (Activity $a) => [
            'id' => $a->id,
            'res_model' => $a->res_model,
            'res_id' => $a->res_id,
            'activity_type' => $a->activity_type,
            'summary' => $a->summary,
            'note' => $a->note,
            'due_date' => $a->due_date?->toDateString(),
            'assigned_to_name' => $a->assignee?->name,
            'state' => $a->state,
            'completed_at' => $a->completed_at?->toIso8601String(),
        ]);

        return response()->json(['data' => $items]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'res_model' => ['required', 'string', 'max:48'],
            'res_id' => ['required', 'string', 'max:64'],
            'activity_type' => ['required', 'string', 'in:call,email,meeting,todo'],
            'summary' => ['required', 'string', 'max:160'],
            'note' => ['nullable', 'string', 'max:1000'],
            'due_date' => ['nullable', 'date'],
        ]);

        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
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

    public function complete(int $id): JsonResponse
    {
        $act = Activity::findOrFail($id);
        $act->state = 'done';
        $act->completed_at = now();
        $act->save();

        return response()->json($act);
    }
}
