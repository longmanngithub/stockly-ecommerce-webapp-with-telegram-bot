<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Rules\StrongPassword;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class UserManagementController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = User::with(['customRole', 'permissionOverrides'])->latest('id');

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($role = trim((string) $request->query('role', ''))) {
            $query->where('role', $role);
        }

        $perPage = min(100, max(5, (int) $request->query('per_page', 15)));
        $paginator = $query->paginate($perPage);

        $data = collect($paginator->items())->map(fn (User $u) => $this->serialize($u));

        return response()->json([
            'data' => $data,
            'meta' => [
                'page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'total_pages' => $paginator->lastPage(),
                'has_more' => $paginator->hasMorePages(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $roles = array_map(fn (UserRole $r) => $r->value, UserRole::cases());
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => [
                'required',
                'string',
                new StrongPassword($request->input('email'), $request->input('name')),
            ],
            'role' => ['required', 'string', Rule::in($roles)],
            'custom_role_id' => ['nullable', 'integer', 'exists:roles,id'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
            'is_active' => ['nullable', 'boolean'],
            'permission_overrides' => ['nullable', 'array'],
            'permission_overrides.*.key' => ['required', 'string'],
            'permission_overrides.*.effect' => ['required', 'string', Rule::in(['grant', 'revoke'])],
        ]);

        $user = DB::transaction(function () use ($data) {
            $u = User::create([
                'name' => $data['name'],
                'email' => strtolower($data['email']),
                'password' => $data['password'],
                'role' => UserRole::from($data['role']),
                'custom_role_id' => $data['custom_role_id'] ?? null,
                'avatar_url' => $data['avatar_url'] ?? null,
                'is_active' => $data['is_active'] ?? true,
            ]);

            if (!empty($data['permission_overrides'])) {
                $this->syncOverrides($u, $data['permission_overrides']);
            }
            return $u;
        });

        AuditLogger::record('user.created', 'user', (string) $user->id, [
            'email' => $user->email,
            'role' => $user->role->value,
        ], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serialize($user->load(['customRole', 'permissionOverrides'])), 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        $user = User::findOrFail($id);
        $roles = array_map(fn (UserRole $r) => $r->value, UserRole::cases());

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'role' => ['nullable', 'string', Rule::in($roles)],
            'custom_role_id' => ['nullable', 'integer', 'exists:roles,id'],
            'clear_custom_role' => ['nullable', 'boolean'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
            'is_active' => ['nullable', 'boolean'],
            'password' => [
                'nullable',
                'string',
                new StrongPassword($user->email, $request->input('name') ?? $user->name),
            ],
            'permission_overrides' => ['nullable', 'array'],
            'permission_overrides.*.key' => ['required', 'string'],
            'permission_overrides.*.effect' => ['required', 'string', Rule::in(['grant', 'revoke'])],
        ]);

        DB::transaction(function () use ($user, $data): void {
            if (isset($data['name'])) {
                $user->name = $data['name'];
            }
            if (isset($data['role'])) {
                $user->role = UserRole::from($data['role']);
            }
            if (!empty($data['clear_custom_role'])) {
                $user->custom_role_id = null;
            } elseif (array_key_exists('custom_role_id', $data)) {
                $user->custom_role_id = $data['custom_role_id'];
            }
            if (array_key_exists('avatar_url', $data)) {
                $user->avatar_url = $data['avatar_url'];
            }
            if (array_key_exists('is_active', $data)) {
                $user->is_active = (bool) $data['is_active'];
            }
            if (!empty($data['password'])) {
                $user->password = $data['password'];
            }
            $user->save();

            if (array_key_exists('permission_overrides', $data)) {
                $this->syncOverrides($user, $data['permission_overrides'] ?? []);
            }
        });

        AuditLogger::record('user.updated', 'user', (string) $user->id, [
            'role' => $user->role->value,
            'is_active' => $user->is_active,
        ], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serialize($user->fresh(['customRole', 'permissionOverrides'])));
    }

    public function destroy(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $target = User::findOrFail($id);

        if ($actor && $actor->id === $target->id) {
            return response()->json(['error' => 'invalid_operation', 'message' => 'Cannot deactivate your own account.'], 422);
        }

        $target->is_active = false;
        $target->save();

        AuditLogger::record('user.deactivated', 'user', (string) $target->id, ['email' => $target->email], $actor, $request);

        return response()->json(['deactivated' => true, 'id' => $target->id]);
    }

    private function syncOverrides(User $user, array $overrides): void
    {
        $syncData = [];
        if (!empty($overrides)) {
            $keys = array_column($overrides, 'key');
            $permMap = Permission::whereIn('key', $keys)->pluck('id', 'key');
            foreach ($overrides as $item) {
                if (isset($permMap[$item['key']])) {
                    $syncData[$permMap[$item['key']]] = ['effect' => $item['effect']];
                }
            }
        }
        $user->permissionOverrides()->sync($syncData);
    }

    private function serialize(User $u): array
    {
        return [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'role' => $u->role->value,
            'custom_role_id' => $u->custom_role_id,
            'custom_role_name' => $u->customRole?->name,
            'avatar_url' => $u->avatar_url,
            'is_active' => $u->is_active ?? true,
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'permissions' => $u->effectivePermissions(),
            'overrides' => $u->permissionOverrides->map(fn ($p) => [
                'key' => $p->key,
                'effect' => $p->pivot->effect,
            ])->values(),
            'created_at' => $u->created_at?->toIso8601String(),
        ];
    }
}
