<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class RbacUserAndOnboardingTest extends TestCase
{
    use RefreshDatabase;

    public function test_coarse_and_fine_grained_rbac_with_overrides(): void
    {
        $this->seed();

        $viewer = User::create([
            'name' => 'Audit Viewer',
            'email' => 'viewer@stockly.io',
            'password' => 'secret-pass-2026',
            'role' => UserRole::Viewer,
            'is_active' => true,
        ]);

        $login = $this->postJson('/api/auth/login', [
            'email' => 'viewer@stockly.io',
            'password' => 'secret-pass-2026',
        ])->assertStatus(200);
        $viewerToken = $login->json('token');

        // Viewer lacks users.read -> 403
        $this->withToken($viewerToken)->getJson('/api/users')->assertStatus(403);

        // Super Admin logs in and grants viewer users.read override
        $superLogin = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertStatus(200);
        $superToken = $superLogin->json('token');

        $this->withToken($superToken)->patchJson("/api/users/{$viewer->id}", [
            'permission_overrides' => [
                ['key' => 'users.read', 'effect' => 'grant'],
            ],
        ])->assertStatus(200);

        // Viewer can now read users -> 200, but still cannot manage users -> 403
        $this->withToken($viewerToken)->getJson('/api/users')->assertStatus(200);
        $this->withToken($viewerToken)->postJson('/api/users', [
            'name' => 'Blocked',
            'email' => 'blocked@stockly.io',
            'password' => 'secret-pass-2026',
            'role' => 'viewer',
        ])->assertStatus(403);
    }

    public function test_super_admin_custom_role_and_onboarding_workflow(): void
    {
        $this->seed();
        \App\Models\PlatformSetting::query()->update(['onboarding_completed_at' => null]);
        Http::fake(['*' => Http::response(['id' => 10, 'code' => 'EU1', 'name' => 'Berlin Hub'], 201)]);

        $superToken = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertStatus(200)->json('token');

        $adminToken = $this->postJson('/api/auth/login', [
            'email' => 'admin@stockly.io',
            'password' => 'stockly-admin-2026',
        ])->assertStatus(200)->json('token');

        // Non-super admin cannot complete platform onboarding -> 403
        $this->withToken($adminToken)->postJson('/api/onboarding/complete', [
            'company_name' => 'Stockly EU',
            'currency' => 'EUR',
            'country_code' => 'DE',
        ])->assertStatus(403);

        // Super Admin completes onboarding -> 200
        $this->withToken($superToken)->postJson('/api/onboarding/complete', [
            'company_name' => 'Stockly Enterprise Studio',
            'currency' => 'USD',
            'default_tax_rate' => 8.5,
            'country_code' => 'US',
            'default_warehouse_code' => 'WH',
            'auto_replenish_enabled' => true,
        ])->assertStatus(200)->assertJsonPath('completed', true);

        $this->withToken($superToken)->getJson('/api/onboarding/status')
            ->assertStatus(200)
            ->assertJsonPath('completed', true)
            ->assertJsonPath('settings.company_name', 'Stockly Enterprise Studio');

        // One-time guard: re-running onboarding after completion returns 409
        $this->withToken($superToken)->postJson('/api/onboarding/complete', [
            'company_name' => 'Stockly Retry',
            'currency' => 'USD',
            'country_code' => 'US',
        ])->assertStatus(409)->assertJsonPath('error', 'onboarding_already_completed');

        // Create custom role
        $roleRes = $this->withToken($superToken)->postJson('/api/roles', [
            'name' => 'Warehouse Auditor',
            'permissions' => ['inventory.read', 'audit.read'],
        ])->assertStatus(201);
        $this->assertContains('audit.read', $roleRes->json('permissions'));
    }
}
