<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\RbacCatalog;
use App\Services\RedisStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class RoleManagementController extends Controller
{
    public function permissions(): JsonResponse
    {
        foreach (RbacCatalog::dbRows() as $p) {
            Permission::updateOrCreate(['key' => $p['key']], $p);
        }
        $parentMap = RbacCatalog::parentMap();
        $orderMap = array_flip(array_column(RbacCatalog::PERMISSIONS, 'key'));
        $rows = Permission::all()
            ->sortBy(fn (Permission $p) => $orderMap[$p->key] ?? PHP_INT_MAX)
            ->values()
            ->map(function (Permission $p) use ($parentMap) {
                return [
                    'id' => $p->id,
                    'key' => $p->key,
                    'group' => $p->group,
                    'parent' => $parentMap[$p->key] ?? null,
                    'label' => $p->label,
                    'description' => $p->description,
                ];
            });
        return response()->json(['data' => $rows]);
    }

    public function index(): JsonResponse
    {
        // Idempotent ensure: sync system permissions, roles, and primary user_roles memberships
        $permMap = [];
        foreach (RbacCatalog::dbRows() as $p) {
            $permModel = Permission::updateOrCreate(['key' => $p['key']], $p);
            $permMap[$p['key']] = $permModel->id;
        }
        $roleIdBySlug = [];
        foreach (RbacCatalog::roleDefaults() as $slug => $cfg) {
            $role = Role::firstOrCreate(
                ['slug' => $slug],
                [
                    'name' => $cfg['name'],
                    'description' => $cfg['description'],
                    'color' => $cfg['color'] ?? '#2563EB',
                    'is_system' => true,
                ]
            );
            $role->permissions()->sync(array_values(array_intersect_key($permMap, array_flip($cfg['permissions']))));
            $roleIdBySlug[$slug] = $role->id;
        }
        foreach (User::with('roles')->get() as $u) {
            $slug = $u->role?->value;
            if ($slug && isset($roleIdBySlug[$slug]) && !$u->roles->contains('id', $roleIdBySlug[$slug])) {
                $u->roles()->syncWithoutDetaching([$roleIdBySlug[$slug]]);
            }
        }

        $roles = Role::with(['permissions', 'users'])
            ->orderBy('id')
            ->get()
            ->map(fn (Role $r) => $this->serializeRole($r));

        return response()->json(['data' => $roles]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'slug' => ['nullable', 'string', 'max:64', 'unique:roles,slug'],
            'description' => ['nullable', 'string', 'max:255'],
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'permissions' => ['nullable', 'array'],
            'permissions.*' => ['string'],
        ]);

        if (!empty($data['permissions']) && $err = $this->validateCustomPermissionsBoundary($actor, $data['permissions'])) {
            return $err;
        }

        $slug = $data['slug'] ?? Str::slug($data['name'], '_');
        if ($slug === '' || Role::where('slug', $slug)->exists()) {
            $slug = ($slug ?: 'role') . '_' . Str::random(4);
        }

        $role = Role::create([
            'slug' => $slug,
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'color' => $data['color'] ?? '#2563EB',
            'is_system' => false,
        ]);

        if (!empty($data['permissions'])) {
            $permIds = Permission::whereIn('key', $data['permissions'])->pluck('id')->all();
            $role->permissions()->sync($permIds);
        }

        AuditLogger::record('role.created', 'role', (string) $role->id, ['slug' => $role->slug], $actor, $request);

        return response()->json($this->serializeRole($role->fresh(['permissions', 'users'])), 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $role = Role::with(['permissions', 'users'])->findOrFail($id);
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:255'],
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'permissions' => ['nullable', 'array'],
            'permissions.*' => ['string'],
        ]);

        if ($role->is_system) {
            if (isset($data['name']) && trim($data['name']) !== '' && $data['name'] !== $role->name) {
                return response()->json([
                    'error' => 'system_role_immutable',
                    'message' => 'System role names are fixed and cannot be renamed.',
                ], 422);
            }
            if (array_key_exists('permissions', $data) && $data['permissions'] !== null) {
                $current = $role->permissions->pluck('key')->sort()->values()->all();
                $incoming = collect($data['permissions'])->unique()->sort()->values()->all();
                if ($current !== $incoming) {
                    return response()->json([
                        'error' => 'system_role_immutable',
                        'message' => 'This is a system role — its permissions are fixed. You can still update its display color and members.',
                    ], 422);
                }
            }
        } else {
            if (isset($data['name']) && trim($data['name']) !== '') {
                $role->name = trim($data['name']);
            }
            if (array_key_exists('permissions', $data) && is_array($data['permissions'])) {
                if ($err = $this->validateCustomPermissionsBoundary($actor, $data['permissions'])) {
                    return $err;
                }
                $permIds = Permission::whereIn('key', $data['permissions'])->pluck('id')->all();
                $role->permissions()->sync($permIds);
            }
        }

        if (array_key_exists('description', $data)) {
            $role->description = $data['description'];
        }
        if (!empty($data['color'])) {
            $role->color = $data['color'];
        }
        $role->save();
        RedisStore::bumpRbacEpoch();

        AuditLogger::record('role.updated', 'role', (string) $role->id, ['slug' => $role->slug], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeRole($role->fresh(['permissions', 'users'])));
    }

    public function addMember(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $role = Role::findOrFail($id);
        if (in_array($role->slug, ['super_admin', 'admin'], true) && $actor && !$this->isSuperAdminActor($actor)) {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only a Super Administrator can assign Administrator or Super Administrator roles.',
            ], 403);
        }

        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
        ]);

        /** @var User $target */
        $target = User::with('roles')->findOrFail($data['user_id']);
        $role->users()->syncWithoutDetaching([$target->id]);

        // If a customer receives a staff role, ensure primary role reflects non-customer
        if ($target->role === UserRole::Customer && $role->slug !== 'customer') {
            $enum = UserRole::tryFrom($role->slug);
            $target->role = $enum ?? UserRole::Viewer;
            if (!$enum) {
                $target->custom_role_id = $role->id;
            }
            $target->save();
        }

        $target->invalidateRbacCache();
        AuditLogger::record('role.member_added', 'role', (string) $role->id, ['user_id' => $target->id, 'slug' => $role->slug], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeRole($role->fresh(['permissions', 'users'])));
    }

    public function removeMember(int $id, int $userId, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $role = Role::with('users')->findOrFail($id);
        if (in_array($role->slug, ['super_admin', 'admin'], true) && $actor && !$this->isSuperAdminActor($actor)) {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only a Super Administrator can remove members from Administrator or Super Administrator roles.',
            ], 403);
        }
        if ($role->slug === 'super_admin' && $role->users()->count() <= 1 && $role->users()->where('users.id', $userId)->exists()) {
            return response()->json([
                'error' => 'last_super_admin',
                'message' => 'Cannot remove the last Super Administrator.',
            ], 422);
        }

        $role->users()->detach($userId);

        /** @var User|null $target */
        $target = User::with('roles')->find($userId);
        if ($target && $target->role->value === $role->slug) {
            $fallback = $target->roles->first(fn (Role $r) => UserRole::tryFrom($r->slug) !== null);
            $target->role = $fallback ? UserRole::from($fallback->slug) : UserRole::Customer;
            $target->save();
        }
        if ($target && $target->custom_role_id === $role->id) {
            $target->custom_role_id = null;
            $target->save();
        }

        $target?->invalidateRbacCache();
        AuditLogger::record('role.member_removed', 'role', (string) $role->id, ['user_id' => $userId, 'slug' => $role->slug], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeRole($role->fresh(['permissions', 'users'])));
    }

    public function destroy(int $id, Request $request): JsonResponse
    {
        $role = Role::findOrFail($id);
        if ($role->is_system) {
            return response()->json(['error' => 'system_role_protected', 'message' => 'System roles cannot be deleted.'], 422);
        }
        $role->delete();
        RedisStore::bumpRbacEpoch();
        AuditLogger::record('role.deleted', 'role', (string) $id, [], $request->attributes->get('auth_user'), $request);
        return response()->json(['deleted' => true]);
    }

    private function isSuperAdminActor(User $actor): bool
    {
        return $actor->highestPriorityRoleSlug() === 'super_admin';
    }

    /**
     * @param string[] $permissions
     */
    private function validateCustomPermissionsBoundary(?User $actor, array $permissions): ?JsonResponse
    {
        if (!$actor || $this->isSuperAdminActor($actor)) {
            return null;
        }

        foreach ($permissions as $permKey) {
            if (in_array($permKey, RbacCatalog::SYSTEM_ONLY_PERMISSIONS, true) || !$actor->hasPermission($permKey)) {
                return response()->json([
                    'error' => 'insufficient_privilege',
                    'message' => "Cannot assign system or unheld permission '{$permKey}' without Super Administrator access.",
                ], 403);
            }
        }

        return null;
    }

    private function serializeRole(Role $r): array
    {
        $members = $r->users->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'avatar_url' => $u->avatar_url,
            'is_active' => $u->is_active ?? true,
        ])->values();

        return [
            'id' => $r->id,
            'slug' => $r->slug,
            'name' => $r->name,
            'description' => $r->description,
            'color' => $r->color ?: '#2563EB',
            'is_system' => $r->is_system,
            'permissions' => $r->permissions->pluck('key')->values(),
            'members_count' => $members->count(),
            'members' => $members,
        ];
    }
}
