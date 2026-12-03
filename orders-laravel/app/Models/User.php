<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Services\RbacCatalog;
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

    public function permissionOverrides(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'user_permission_overrides')
            ->withPivot('effect')
            ->withTimestamps();
    }

    /**
     * Resolves coarse role permissions combined with fine-grained per-user grant/revoke overrides.
     *
     * @return string[]
     */
    public function effectivePermissions(): array
    {
        if ($this->role === UserRole::SuperAdmin) {
            return array_column(RbacCatalog::PERMISSIONS, 'key');
        }

        $base = [];
        $roleModel = $this->custom_role_id
            ? $this->customRole()->with('permissions')->first()
            : Role::with('permissions')->where('slug', $this->role->value)->first();

        if ($roleModel) {
            $base = $roleModel->permissions->pluck('key')->all();
        } else {
            $defaults = RbacCatalog::roleDefaults();
            $base = $defaults[$this->role->value]['permissions'] ?? [];
        }

        $set = array_fill_keys($base, true);
        foreach ($this->permissionOverrides()->get() as $perm) {
            if ($perm->pivot->effect === 'revoke') {
                unset($set[$perm->key]);
            } else {
                $set[$perm->key] = true;
            }
        }

        $keys = array_keys($set);
        sort($keys);
        return $keys;
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->role === UserRole::SuperAdmin) {
            return true;
        }
        return in_array($permission, $this->effectivePermissions(), true);
    }
}
