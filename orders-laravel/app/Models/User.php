<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Services\OpaClient;
use App\Services\RbacCatalog;
use App\Services\RedisStore;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'custom_role_id',
        'partner_id',
        'avatar_url',
        'is_active',
        'last_login_at',
        'api_token',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'api_token',
    ];

    protected static function booted(): void
    {
        static::created(function (User $user): void {
            $slug = $user->role?->value;
            if (!$slug) {
                return;
            }
            try {
                $roleId = Role::where('slug', $slug)->value('id');
                if ($roleId) {
                    $user->roles()->syncWithoutDetaching([$roleId]);
                }
            } catch (\Throwable) {
                // Ignore if roles table is not yet populated in isolated schema tests
            }
        });
    }

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'last_login_at' => 'datetime',
            'password' => 'hashed',
            'role' => UserRole::class,
            'is_active' => 'boolean',
        ];
    }

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }

    public function customRole(): BelongsTo
    {
        return $this->belongsTo(Role::class, 'custom_role_id');
    }

    public function roles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'user_roles')->withTimestamps();
    }

    public function permissionOverrides(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'user_permission_overrides')
            ->withPivot('effect')
            ->withTimestamps();
    }

    public function isStaff(): bool
    {
        if ($this->role !== UserRole::Customer) {
            return true;
        }
        if ($this->custom_role_id !== null) {
            return true;
        }
        $assigned = $this->relationLoaded('roles')
            ? $this->roles
            : $this->roles()->get();
        return $assigned->contains(fn (Role $r) => $r->slug !== 'customer');
    }

    public function highestPriorityRoleSlug(): string
    {
        $assigned = $this->relationLoaded('roles')
            ? $this->roles
            : $this->roles()->get();

        $slugs = $assigned->pluck('slug')->all();
        if (!in_array($this->role->value, $slugs, true)) {
            $slugs[] = $this->role->value;
        }

        $priority = [
            'super_admin',
            'admin',
            'sales_manager',
            'inventory_manager',
            'purchasing_manager',
            'salesman',
            'inventory_user',
            'viewer',
            'customer',
        ];

        foreach ($priority as $candidate) {
            if ($candidate !== 'customer' && in_array($candidate, $slugs, true)) {
                return $candidate;
            }
        }

        // If user holds a custom non-customer role alongside customer, return it
        foreach ($slugs as $s) {
            if ($s !== 'customer') {
                return $s;
            }
        }

        return 'customer';
    }

    public function invalidateRbacCache(): void
    {
        $epoch = RedisStore::rbacEpoch();
        RedisStore::unlink("stockly:rbac:v{$epoch}:u:{$this->id}");
    }

    /**
     * Collects assigned role slugs & unioned permissions across all roles for this user.
     *
     * @return array{slugs: string[], permissions: string[], grants: string[], revokes: string[]}
     */
    private function collectPolicyContext(): array
    {
        $assignedRoles = $this->relationLoaded('roles')
            ? $this->roles
            : $this->roles()->with('permissions')->get();

        if ($assignedRoles->isNotEmpty() && !$assignedRoles->first()->relationLoaded('permissions')) {
            $assignedRoles->load('permissions');
        }

        $slugs = $assignedRoles->pluck('slug')->all();
        if (!in_array($this->role->value, $slugs, true)) {
            $slugs[] = $this->role->value;
        }

        $basePerms = [];
        foreach ($assignedRoles as $roleModel) {
            foreach ($roleModel->permissions as $p) {
                $basePerms[] = $p->key;
            }
        }

        if ($this->custom_role_id && !$assignedRoles->contains('id', $this->custom_role_id)) {
            $custom = $this->customRole()->with('permissions')->first();
            if ($custom) {
                $slugs[] = $custom->slug;
                foreach ($custom->permissions as $p) {
                    $basePerms[] = $p->key;
                }
            }
        }

        if (empty($basePerms)) {
            $primaryModel = Role::with('permissions')->where('slug', $this->role->value)->first();
            if ($primaryModel && $primaryModel->permissions->isNotEmpty()) {
                $basePerms = $primaryModel->permissions->pluck('key')->all();
            } else {
                $defaults = RbacCatalog::roleDefaults();
                $basePerms = $defaults[$this->role->value]['permissions'] ?? [];
            }
        }

        $grants = [];
        $revokes = [];
        $overrides = $this->relationLoaded('permissionOverrides')
            ? $this->permissionOverrides
            : $this->permissionOverrides()->get();

        foreach ($overrides as $perm) {
            if ($perm->pivot->effect === 'revoke') {
                $revokes[] = $perm->key;
            } else {
                $grants[] = $perm->key;
            }
        }

        return [
            'slugs' => array_values(array_unique($slugs)),
            'permissions' => array_values(array_unique($basePerms)),
            'grants' => array_values(array_unique($grants)),
            'revokes' => array_values(array_unique($revokes)),
        ];
    }

    /**
     * Evaluates effective permissions via Open Policy Agent (OPA) combining multi-role union + overrides,
     * backed by a Redis TTL cache keyed by RBAC epoch + user id.
     *
     * @return string[]
     */
    public function effectivePermissions(): array
    {
        $epoch = RedisStore::rbacEpoch();
        $cacheKey = "stockly:rbac:v{$epoch}:u:{$this->id}";
        $cached = RedisStore::getJson($cacheKey);
        if (is_array($cached) && isset($cached['permissions']) && is_array($cached['permissions'])) {
            return $cached['permissions'];
        }

        $ctx = $this->collectPolicyContext();
        $perms = app(OpaClient::class)->effectivePermissions(
            $ctx['slugs'],
            $ctx['permissions'],
            $ctx['grants'],
            $ctx['revokes'],
            $this->is_active ?? true,
            $this->partner_id
        );

        RedisStore::setJson($cacheKey, ['permissions' => $perms], RedisStore::TTL_RBAC);
        return $perms;
    }

    public function hasPermission(string $permission, ?int $resourceOwnerId = null): bool
    {
        $ctx = $this->collectPolicyContext();
        return app(OpaClient::class)->evaluate(
            $permission,
            $ctx['slugs'],
            $ctx['permissions'],
            $ctx['grants'],
            $ctx['revokes'],
            $this->is_active ?? true,
            $this->partner_id,
            $resourceOwnerId
        );
    }
}
