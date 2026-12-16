<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\Partner;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SaleOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SecurityHardeningAndRbacSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_and_admin_are_assigned_in_rbac_roles_and_separated(): void
    {
        $this->seed();

        $superToken = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertStatus(200)->json('token');

        $rolesRes = $this->withToken($superToken)->getJson('/api/roles')->assertStatus(200);
        $roles = collect($rolesRes->json('data'));

        $superRole = $roles->firstWhere('slug', 'super_admin');
        $adminRole = $roles->firstWhere('slug', 'admin');

        $this->assertNotNull($superRole);
        $this->assertNotNull($adminRole);
        $this->assertGreaterThanOrEqual(1, $superRole['members_count']);
        $this->assertGreaterThanOrEqual(1, $adminRole['members_count']);
        $this->assertContains('superadmin@stockly.io', array_column($superRole['members'], 'email'));
        $this->assertContains('admin@stockly.io', array_column($adminRole['members'], 'email'));
        $this->assertContains('integrations.manage', $superRole['permissions']);

        // Operations Admin must hold operational permissions, NOT system/vault/RBAC/audit permissions
        foreach (['orders.write', 'inventory.write', 'purchasing.write', 'crm.manage', 'contacts.write', 'reports.read', 'users.manage'] as $opsPerm) {
            $this->assertContains($opsPerm, $adminRole['permissions']);
        }
        foreach (['integrations.manage', 'settings.manage', 'onboarding.manage', 'roles.manage', 'bot.manage', 'audit.read'] as $sysPerm) {
            $this->assertNotContains($sysPerm, $adminRole['permissions']);
        }
    }

    public function test_seeded_demo_accounts_all_authenticate_with_distinct_rbac_scopes(): void
    {
        $this->seed();

        $accounts = [
            ['superadmin@stockly.io', 'stockly-superadmin-2026', 'super_admin', true],
            ['admin@stockly.io', 'stockly-admin-2026', 'admin', true],
            ['sales.manager@stockly.io', 'stockly-salesmgr-2026', 'sales_manager', true],
            ['sales.rep@stockly.io', 'stockly-salesrep-2026', 'salesman', true],
            ['warehouse.manager@stockly.io', 'stockly-whmgr-2026', 'inventory_manager', true],
            ['warehouse.clerk@stockly.io', 'stockly-whclerk-2026', 'inventory_user', true],
            ['procurement@stockly.io', 'stockly-procure-2026', 'purchasing_manager', true],
            ['auditor@stockly.io', 'stockly-auditor-2026', 'viewer', true],
            ['elena@atelier.us', 'stockly-customer-2026', 'customer', false],
            ['kenji@tokyo-studio.jp', 'stockly-customer-2026', 'customer', false],
        ];

        foreach ($accounts as [$email, $password, $expectedRole, $expectedStaff]) {
            $res = $this->postJson('/api/auth/login', [
                'email' => $email,
                'password' => $password,
            ])->assertOk();
            $res->assertJsonPath('user.role', $expectedRole);
            $res->assertJsonPath('user.is_staff', $expectedStaff);
        }
    }

    public function test_admin_cannot_escalate_or_access_system_endpoints_and_custom_role_escalation_is_blocked(): void
    {
        $this->seed();

        $adminToken = $this->postJson('/api/auth/login', [
            'email' => 'admin@stockly.io',
            'password' => 'stockly-admin-2026',
        ])->assertStatus(200)->json('token');

        $superRoleId = Role::where('slug', 'super_admin')->value('id');
        $elenaUserId = User::where('email', 'elena@atelier.us')->value('id');

        // Operations Admin lacks system permissions (403 forbidden at middleware)
        $this->withToken($adminToken)->getJson('/api/settings')->assertStatus(403);
        $this->withToken($adminToken)->getJson('/api/audit-logs')->assertStatus(403);
        $this->withToken($adminToken)->postJson("/api/roles/{$superRoleId}/members", [
            'user_id' => $elenaUserId,
        ])->assertStatus(403)->assertJsonPath('error', 'forbidden');

        // Operations Admin cannot grant system overrides via UserManagementController
        $this->withToken($adminToken)->patchJson("/api/users/{$elenaUserId}", [
            'permission_overrides' => [
                ['key' => 'integrations.manage', 'effect' => 'grant'],
            ],
        ])->assertStatus(403)->assertJsonPath('error', 'insufficient_privilege');

        // Even if a non-super-admin user is granted roles.manage, they cannot assign super_admin/admin or create a custom role with system permissions
        $rolesPerm = Permission::where('key', 'roles.manage')->firstOrFail();
        $delegated = User::create([
            'name' => 'Delegated Role Manager',
            'email' => 'delegated-rm@stockly.io',
            'password' => 'DelegatedVault#2026!',
            'role' => UserRole::SalesManager,
            'is_active' => true,
        ]);
        $delegated->permissionOverrides()->attach($rolesPerm->id, ['effect' => 'grant']);
        $delegated->invalidateRbacCache();

        $delToken = $this->postJson('/api/auth/login', [
            'email' => 'delegated-rm@stockly.io',
            'password' => 'DelegatedVault#2026!',
        ])->assertOk()->json('token');

        $this->withToken($delToken)->postJson("/api/roles/{$superRoleId}/members", [
            'user_id' => $delegated->id,
        ])->assertStatus(403)->assertJsonPath('error', 'insufficient_privilege');

        $this->withToken($delToken)->postJson('/api/roles', [
            'name' => 'Backdoor Vault Role',
            'permissions' => ['integrations.manage'],
        ])->assertStatus(403)->assertJsonPath('error', 'insufficient_privilege');

        // Deactivating a user immediately revokes their active Bearer token
        $superToken = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertOk()->json('token');

        $this->withToken($delToken)->getJson('/api/auth/me')->assertOk();
        $this->withToken($superToken)->deleteJson("/api/users/{$delegated->id}")->assertOk();
        $this->withToken($delToken)->getJson('/api/auth/me')->assertStatus(401);
    }

    public function test_customer_cannot_forge_partner_or_mark_order_paid_on_create(): void
    {
        $this->seed();
        Http::fake([
            '*/api/v1/products/SKU-1/price*' => Http::response(['unit_price' => 579.00, 'name' => 'Phone (4a) Pro', 'category' => 'Phones'], 200),
            '*' => Http::response([], 200),
        ]);

        $victimPartner = Partner::create([
            'name' => 'Victim Account',
            'email' => 'victim@example.com',
            'country_code' => 'US',
        ]);

        $custToken = $this->postJson('/api/auth/login', [
            'email' => 'elena@atelier.us',
            'password' => 'stockly-customer-2026',
        ])->assertStatus(200)->json('token');

        $custUser = \App\Models\User::where('email', 'elena@atelier.us')->firstOrFail();

        $res = $this->withToken($custToken)->postJson('/api/orders', [
            'partner_id' => $victimPartner->id,
            'auto_confirm' => true,
            'payment_state' => 'paid',
            'lines' => [
                ['sku' => 'SKU-1', 'quantity' => 1, 'discount' => 99],
            ],
        ])->assertStatus(201);

        $order = SaleOrder::where('name', $res->json('name'))->firstOrFail();
        $this->assertEquals($custUser->partner_id, $order->partner_id);
        $this->assertEquals(OrderStatus::Draft, $order->state);
        $this->assertEquals('unpaid', $order->payment_state);
        $this->assertEquals(579.00, (float) $order->amount_total);
    }

    public function test_public_register_is_strictly_customer_only_and_blocks_staff_emails_and_invites(): void
    {
        $this->seed();

        $strongPass = 'Correct-Horse-Battery-2026!';

        // 1. Attempting to pass privileged/role fields on public register fails validation (422)
        $this->postJson('/api/auth/register', [
            'name' => 'Tampered User',
            'email' => 'tamper@example.com',
            'password' => $strongPass,
            'password_confirmation' => $strongPass,
            'role' => 'admin',
        ])->assertStatus(422);

        $this->postJson('/api/auth/register', [
            'name' => 'Tampered Staff Flag',
            'email' => 'tamper2@example.com',
            'password' => $strongPass,
            'password_confirmation' => $strongPass,
            'is_staff' => true,
        ])->assertStatus(422);

        // 2. Corporate @stockly.io emails cannot register via public customer signup
        $this->postJson('/api/auth/register', [
            'name' => 'Rogue Staff',
            'email' => 'rogue.staff@stockly.io',
            'password' => $strongPass,
            'password_confirmation' => $strongPass,
        ])->assertStatus(422)->assertJsonPath('error', 'staff_invite_required');

        // 3. Emails with an active pending staff invitation cannot register via public signup
        $superToken = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertStatus(200)->json('token');

        $inventoryRole = Role::where('slug', 'inventory_manager')->firstOrFail();

        $this->withToken($superToken)->postJson('/api/staff/invitations', [
            'name' => 'Pending Hire',
            'email' => 'pending.hire@example.com',
            'role_ids' => [$inventoryRole->id],
        ])->assertStatus(201);

        $this->postJson('/api/auth/register', [
            'name' => 'Pending Hire',
            'email' => 'pending.hire@example.com',
            'password' => $strongPass,
            'password_confirmation' => $strongPass,
        ])->assertStatus(422)->assertJsonPath('error', 'staff_invite_required');

        // 4. Legitimate customer signup succeeds and strictly gets Customer role
        $custRes = $this->postJson('/api/auth/register', [
            'name' => 'Legit Buyer',
            'email' => 'buyer@example.com',
            'password' => $strongPass,
            'password_confirmation' => $strongPass,
            'country_code' => 'US',
        ])->assertStatus(201);

        $this->assertEquals('customer', $custRes->json('user.role'));
        $this->assertFalse((bool) $custRes->json('user.is_staff'));
    }

    public function test_only_super_admin_and_admin_can_invite_staff_and_customer_role_is_blocked(): void
    {
        $this->seed();

        $superToken = $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertStatus(200)->json('token');

        $customerRole = Role::where('slug', 'customer')->firstOrFail();
        $inventoryRole = Role::where('slug', 'inventory_manager')->firstOrFail();
        $adminRole = Role::where('slug', 'admin')->firstOrFail();

        // 1. Inviting the 'customer' role as staff is rejected
        $this->withToken($superToken)->postJson('/api/staff/invitations', [
            'name' => 'Bad Role Invite',
            'email' => 'badrole@example.com',
            'role_ids' => [$customerRole->id],
        ])->assertStatus(422)->assertJsonPath('error', 'invalid_staff_role');

        // 2. A custom non-admin staff user even with users.manage cannot invite or create staff
        $customRole = Role::create([
            'slug' => 'delegated_hr',
            'name' => 'Delegated HR',
            'description' => 'Custom role with users.manage',
            'color' => '#3B82F6',
            'is_system' => false,
            'priority' => 30,
        ]);
        $usersManagePerm = Permission::where('key', 'users.manage')->firstOrFail();
        $customRole->permissions()->attach($usersManagePerm->id);

        $hrPass = 'Delegated-HR-Pass-2026!';
        $hrUser = User::create([
            'name' => 'Delegated HR Staff',
            'email' => 'hr.staff@stockly.io',
            'password' => $hrPass,
            'role' => UserRole::Viewer,
            'is_active' => true,
        ]);
        $hrUser->roles()->attach($customRole->id);

        $hrToken = $this->postJson('/api/auth/login', [
            'email' => 'hr.staff@stockly.io',
            'password' => $hrPass,
        ])->assertStatus(200)->json('token');

        $this->withToken($hrToken)->postJson('/api/staff/invitations', [
            'name' => 'Blocked Hire',
            'email' => 'blocked.hire@example.com',
            'role_ids' => [$inventoryRole->id],
        ])->assertStatus(403);

        $this->withToken($hrToken)->postJson('/api/users', [
            'name' => 'Blocked Direct',
            'email' => 'blocked.direct@example.com',
            'password' => $hrPass,
            'role_ids' => [$inventoryRole->id],
        ])->assertStatus(403);

        // 3. Operations Admin can invite operational staff, cannot invite admin, and invitee becomes staff upon accept
        $opsPass = 'Ops-Admin-Pass-2026!';
        $opsAdmin = User::create([
            'name' => 'Ops Admin Test',
            'email' => 'ops.test@stockly.io',
            'password' => $opsPass,
            'role' => UserRole::Admin,
            'is_active' => true,
        ]);
        $opsAdmin->roles()->syncWithoutDetaching([$adminRole->id]);

        $opsToken = $this->postJson('/api/auth/login', [
            'email' => 'ops.test@stockly.io',
            'password' => $opsPass,
        ])->assertStatus(200)->json('token');

        $this->withToken($opsToken)->postJson('/api/staff/invitations', [
            'name' => 'Illegal Admin',
            'email' => 'illegal.admin@example.com',
            'role_ids' => [$adminRole->id],
        ])->assertStatus(403);

        $invRes = $this->withToken($opsToken)->postJson('/api/staff/invitations', [
            'name' => 'Warehouse Lead',
            'email' => 'warehouse.lead@stockly.io',
            'role_ids' => [$inventoryRole->id],
        ])->assertStatus(201);

        $inviteId = $invRes->json('invitation.id');
        $inviteUrl = $invRes->json('invite_url');
        parse_str(parse_url($inviteUrl, PHP_URL_QUERY) ?? '', $query);
        $rawToken = $query['token'] ?? null;
        $this->assertNotEmpty($rawToken);

        // Delegated HR cannot revoke invitations either
        $this->withToken($hrToken)->deleteJson("/api/staff/invitations/{$inviteId}")->assertStatus(403);

        // Accept invitation sets is_staff=true
        $acceptPass = 'Cobalt-Harbor-9482!';
        $acceptRes = $this->postJson('/api/auth/invitations/accept', [
            'token' => $rawToken,
            'name' => 'Warehouse Lead',
            'password' => $acceptPass,
            'password_confirmation' => $acceptPass,
        ])->assertStatus(200);

        $this->assertTrue((bool) $acceptRes->json('user.is_staff'));
    }
}
