<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Models\Partner;
use App\Models\Role;
use App\Models\SaleOrder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SecurityHardeningAndRbacSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_and_admin_are_assigned_in_rbac_roles(): void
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
    }

    public function test_admin_cannot_escalate_to_super_admin_or_grant_vault_privilege(): void
    {
        $this->seed();

        $adminToken = $this->postJson('/api/auth/login', [
            'email' => 'admin@stockly.io',
            'password' => 'stockly-admin-2026',
        ])->assertStatus(200)->json('token');

        $superRoleId = Role::where('slug', 'super_admin')->value('id');
        $elenaUserId = \App\Models\User::where('email', 'elena@atelier.us')->value('id');

        $this->withToken($adminToken)->postJson("/api/roles/{$superRoleId}/members", [
            'user_id' => $elenaUserId,
        ])->assertStatus(403)->assertJsonPath('error', 'insufficient_privilege');

        $this->withToken($adminToken)->patchJson("/api/users/{$elenaUserId}", [
            'permission_overrides' => [
                ['key' => 'integrations.manage', 'effect' => 'grant'],
            ],
        ])->assertStatus(403)->assertJsonPath('error', 'insufficient_privilege');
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
}
