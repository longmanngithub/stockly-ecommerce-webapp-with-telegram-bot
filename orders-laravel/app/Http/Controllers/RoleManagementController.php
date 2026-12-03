<?php

namespace App\Http\Controllers;

use App\Models\Permission;
use App\Models\Role;
use App\Services\AuditLogger;
use App\Services\RbacCatalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class RoleManagementController extends Controller
{
    public function permissions(): JsonResponse
    {
        if (Permission::count() === 0) {
            foreach (RbacCatalog::PERMISSIONS as $p) {
                Permission::firstOrCreate(['key' => $p['key']], $p);
            }
        }
        return response()->json(['data' => Permission::orderBy('group')->orderBy('key')->get()]);
    }

    public function index(): JsonResponse
    {
        $roles = Role::with('permissions')->orderBy('id')->get()->map(fn (Role $r) => [
            'id' => $r->id,
            'slug' => $r->slug,
            'name' => $r->name,
            'description' => $r->description,
            'is_system' => $r->is_system,
            'permissions' => $r->permissions->pluck('key')->values(),
        ]);

        return response()->json(['data' => $roles]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'slug' => ['nullable', 'string', 'max:64', 'unique:roles,slug'],
            'description' => ['nullable', 'string', 'max:255'],
            'permissions' => ['required', 'array', 'min:1'],
            'permissions.*' => ['string'],
        ]);

        $slug = $data['slug'] ?? Str::slug($data['name'], '_');
        if (Role::where('slug', $slug)->exists()) {
            $slug .= '_' . Str::random(4);
        }

        $role = Role::create([
            'slug' => $slug,
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'is_system' => false,
        ]);

        $permIds = Permission::whereIn('key', $data['permissions'])->pluck('id')->all();
        $role->permissions()->sync($permIds);

        AuditLogger::record('role.created', 'role', (string) $role->id, ['slug' => $role->slug], $request->attributes->get('auth_user'), $request);

        return response()->json([
            'id' => $role->id,
            'slug' => $role->slug,
            'name' => $role->name,
            'description' => $role->description,
            'is_system' => $role->is_system,
            'permissions' => $role->permissions()->pluck('key')->values(),
        ], 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        $role = Role::findOrFail($id);
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:255'],
            'permissions' => ['nullable', 'array'],
            'permissions.*' => ['string'],
        ]);

        if (isset($data['name']) && !$role->is_system) {
            $role->name = $data['name'];
        }
        if (array_key_exists('description', $data)) {
            $role->description = $data['description'];
        }
        $role->save();

        if (array_key_exists('permissions', $data)) {
            $permIds = Permission::whereIn('key', $data['permissions'])->pluck('id')->all();
            $role->permissions()->sync($permIds);
        }

        AuditLogger::record('role.updated', 'role', (string) $role->id, ['slug' => $role->slug], $request->attributes->get('auth_user'), $request);

        return response()->json([
            'id' => $role->id,
            'slug' => $role->slug,
            'name' => $role->name,
            'description' => $role->description,
            'is_system' => $role->is_system,
            'permissions' => $role->permissions()->pluck('key')->values(),
        ]);
    }

    public function destroy(int $id, Request $request): JsonResponse
    {
        $role = Role::findOrFail($id);
        if ($role->is_system) {
            return response()->json(['error' => 'system_role_protected', 'message' => 'System roles cannot be deleted.'], 422);
        }
        $role->delete();
        AuditLogger::record('role.deleted', 'role', (string) $id, [], $request->attributes->get('auth_user'), $request);
        return response()->json(['deleted' => true]);
    }
}
