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
        $query = User::with(['customRole', 'roles', 'permissionOverrides', 'partner'])->latest('id');

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $type = trim((string) $request->query('type', ''));
        if ($type === 'customer') {
            $query->where('role', UserRole::Customer->value)
                ->whereDoesntHave('roles', fn ($rq) => $rq->where('slug', '!=', UserRole::Customer->value));
        } elseif ($type === 'staff') {
            $query->where(function ($sq) {
                $sq->where('role', '!=', UserRole::Customer->value)
                    ->orWhereHas('roles', fn ($rq) => $rq->where('slug', '!=', UserRole::Customer->value));
            });
        }

        if ($role = trim((string) $request->query('role', ''))) {
            $query->where(function ($rq) use ($role) {
                $rq->where('role', $role)
                    ->orWhereHas('roles', fn ($sub) => $sub->where('slug', $role));
            });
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
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $roles = array_map(fn (UserRole $r) => $r->value, UserRole::cases());
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => [
                'required',
                'string',
                new StrongPassword($request->input('email'), $request->input('name')),
            ],
            'role' => ['nullable', 'string', Rule::in($roles)],
            'role_ids' => ['nullable', 'array', 'min:1'],
            'role_ids.*' => ['integer', 'exists:roles,id'],
            'custom_role_id' => ['nullable', 'integer', 'exists:roles,id'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
            'is_active' => ['nullable', 'boolean'],
            'permission_overrides' => ['nullable', 'array'],
            'permission_overrides.*.key' => ['required', 'string'],
            'permission_overrides.*.effect' => ['required', 'string', Rule::in(['grant', 'revoke'])],
        ]);

        $roleIds = $this->resolveRequestedRoleIds($data);
        $targetsSuperAdmin = ($data['role'] ?? null) === UserRole::SuperAdmin->value
            || Role::whereIn('id', $roleIds)->where('slug', UserRole::SuperAdmin->value)->exists();
        $grantsPrivilegedOverride = collect($data['permission_overrides'] ?? [])
            ->contains(fn ($ov) => ($ov['effect'] ?? '') === 'grant' && in_array($ov['key'] ?? '', ['integrations.manage', 'onboarding.manage'], true));

        if (($targetsSuperAdmin || $grantsPrivilegedOverride) && $actor && $actor->highestPriorityRoleSlug() !== 'super_admin') {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only a Super Administrator can assign Super Admin roles or system vault privileges.',
            ], 403);
        }

        $user = DB::transaction(function () use ($data, $roleIds) {
            $primaryEnum = $this->derivePrimaryRoleEnum($roleIds, $data['role'] ?? 'viewer');
            $customRoleId = $data['custom_role_id'] ?? $this->findFirstCustomRoleId($roleIds);

            $u = User::create([
                'name' => $data['name'],
                'email' => strtolower($data['email']),
                'password' => $data['password'],
                'role' => $primaryEnum,
                'custom_role_id' => $customRoleId,
                'avatar_url' => $data['avatar_url'] ?? null,
                'is_active' => $data['is_active'] ?? true,
            ]);

            if (!empty($roleIds)) {
                $u->roles()->sync($roleIds);
            }

            if (!empty($data['permission_overrides'])) {
                $this->syncOverrides($u, $data['permission_overrides']);
            }
            return $u;
        });

        AuditLogger::record('user.created', 'user', (string) $user->id, [
            'email' => $user->email,
            'role' => $user->role->value,
        ], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serialize($user->load(['customRole', 'roles', 'permissionOverrides', 'partner'])), 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $user = User::with('roles')->findOrFail($id);
        $roles = array_map(fn (UserRole $r) => $r->value, UserRole::cases());

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'role' => ['nullable', 'string', Rule::in($roles)],
            'role_ids' => ['nullable', 'array', 'min:1'],
            'role_ids.*' => ['integer', 'exists:roles,id'],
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

        $actorIsSuper = !$actor || $actor->highestPriorityRoleSlug() === 'super_admin';
        $targetIsSuper = $user->highestPriorityRoleSlug() === 'super_admin';
        $assignsSuper = ($data['role'] ?? null) === UserRole::SuperAdmin->value
            || (!empty($data['role_ids']) && Role::whereIn('id', $data['role_ids'])->where('slug', UserRole::SuperAdmin->value)->exists());
        $grantsPrivilegedOverride = collect($data['permission_overrides'] ?? [])
            ->contains(fn ($ov) => ($ov['effect'] ?? '') === 'grant' && in_array($ov['key'] ?? '', ['integrations.manage', 'onboarding.manage'], true));

        if (!$actorIsSuper && ($targetIsSuper || $assignsSuper || $grantsPrivilegedOverride)) {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only a Super Administrator can modify Super Admin accounts or grant system vault privileges.',
            ], 403);
        }

        DB::transaction(function () use ($user, $data): void {
            if (isset($data['name'])) {
                $user->name = $data['name'];
            }
            if (array_key_exists('role_ids', $data) && is_array($data['role_ids'])) {
                $roleIds = array_values(array_unique(array_map('intval', $data['role_ids'])));
                $user->roles()->sync($roleIds);
                $user->role = $this->derivePrimaryRoleEnum($roleIds, $data['role'] ?? $user->role->value);
                $user->custom_role_id = $this->findFirstCustomRoleId($roleIds);
            } else {
                if (isset($data['role'])) {
                    $user->role = UserRole::from($data['role']);
                    if ($roleModel = Role::where('slug', $data['role'])->first()) {
                        $user->roles()->syncWithoutDetaching([$roleModel->id]);
                    }
                }
                if (!empty($data['clear_custom_role'])) {
                    $user->custom_role_id = null;
                } elseif (array_key_exists('custom_role_id', $data)) {
                    $user->custom_role_id = $data['custom_role_id'];
                    if ($data['custom_role_id']) {
                        $user->roles()->syncWithoutDetaching([(int) $data['custom_role_id']]);
                    }
                }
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

        $user->invalidateRbacCache();

        AuditLogger::record('user.updated', 'user', (string) $user->id, [
            'role' => $user->role->value,
            'is_active' => $user->is_active,
        ], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serialize($user->fresh(['customRole', 'roles', 'permissionOverrides', 'partner'])));
    }

    public function destroy(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $target = User::findOrFail($id);

        if ($actor && $actor->id === $target->id) {
            return response()->json(['error' => 'invalid_operation', 'message' => 'Cannot deactivate your own account.'], 422);
        }
        if ($target->highestPriorityRoleSlug() === 'super_admin' && $actor && $actor->highestPriorityRoleSlug() !== 'super_admin') {
            return response()->json(['error' => 'insufficient_privilege', 'message' => 'Only a Super Administrator can deactivate a Super Admin account.'], 403);
        }

        $target->is_active = false;
        $target->save();
        $target->invalidateRbacCache();

        AuditLogger::record('user.deactivated', 'user', (string) $target->id, ['email' => $target->email], $actor, $request);

        return response()->json(['deactivated' => true, 'id' => $target->id]);
    }

    private function resolveRequestedRoleIds(array $data): array
    {
        $ids = [];
        if (!empty($data['role_ids'])) {
            $ids = array_map('intval', $data['role_ids']);
        } else {
            $slug = $data['role'] ?? 'viewer';
            if ($primary = Role::where('slug', $slug)->first()) {
                $ids[] = $primary->id;
            }
            if (!empty($data['custom_role_id'])) {
                $ids[] = (int) $data['custom_role_id'];
            }
        }
        return array_values(array_unique($ids));
    }

    private function derivePrimaryRoleEnum(array $roleIds, string $fallback): UserRole
    {
        if (!empty($roleIds)) {
            $roles = Role::whereIn('id', $roleIds)->get();
            foreach (['super_admin', 'admin', 'sales_manager', 'inventory_manager', 'purchasing_manager', 'salesman', 'inventory_user', 'viewer', 'customer'] as $prioritySlug) {
                if ($roles->contains('slug', $prioritySlug)) {
                    return UserRole::from($prioritySlug);
                }
            }
            if ($roles->isNotEmpty()) {
                return UserRole::Viewer;
            }
        }
        return UserRole::tryFrom($fallback) ?? UserRole::Viewer;
    }

    private function findFirstCustomRoleId(array $roleIds): ?int
    {
        if (empty($roleIds)) {
            return null;
        }
        $custom = Role::whereIn('id', $roleIds)->where('is_system', false)->first();
        return $custom?->id;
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
            'role' => $u->highestPriorityRoleSlug(),
            'is_staff' => $u->isStaff(),
            'roles' => $u->roles->map(fn (Role $r) => [
                'id' => $r->id,
                'slug' => $r->slug,
                'name' => $r->name,
                'color' => $r->color ?: '#2563EB',
                'is_system' => $r->is_system,
            ])->values(),
            'custom_role_id' => $u->custom_role_id,
            'custom_role_name' => $u->customRole?->name,
            'avatar_url' => $u->avatar_url,
            'is_active' => $u->is_active ?? true,
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'telegram_chat_id' => $u->partner?->telegram_chat_id,
            'telegram_username' => $u->partner?->telegram_username,
            'permissions' => $u->effectivePermissions(),
            'overrides' => $u->permissionOverrides->map(fn ($p) => [
                'key' => $p->key,
                'effect' => $p->pivot->effect,
            ])->values(),
            'created_at' => $u->created_at?->toIso8601String(),
        ];
    }
}
