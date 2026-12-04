<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Partner;
use App\Models\Permission;
use App\Models\Role;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\RbacCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PaymentsAndRbacUpgradeTest extends TestCase
{
    use RefreshDatabase;

    private function seedRbacAndSuperAdmin(): array
    {
        $permMap = [];
        foreach (RbacCatalog::dbRows() as $p) {
            $perm = Permission::firstOrCreate(['key' => $p['key']], $p);
            $permMap[$p['key']] = $perm->id;
        }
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
        }

        $sa = User::create([
            'name' => 'Super Admin',
            'email' => 'sa@stockly.io',
            'password' => 'SuperAdminVault#2026!',
            'role' => UserRole::SuperAdmin,
        ]);
        $saRole = Role::where('slug', 'super_admin')->firstOrFail();
        $sa->roles()->sync([$saRole->id]);

        $saToken = $this->postJson('/api/auth/login', [
            'email' => 'sa@stockly.io',
            'password' => 'SuperAdminVault#2026!',
        ])->assertOk()->json('token');

        return [$sa, $saToken];
    }

    public function test_multirole_rbac_system_role_immutability_and_opa_overrides(): void
    {
        [, $saToken] = $this->seedRbacAndSuperAdmin();
        $headers = ['Authorization' => "Bearer {$saToken}"];

        // 1. System role permissions and name are immutable, while color/description can update
        $salesMgrRole = Role::where('slug', 'sales_manager')->firstOrFail();
        $this->patchJson("/api/roles/{$salesMgrRole->id}", [
            'name' => 'Renamed Sales',
            'permissions' => ['catalog.read'],
        ], $headers)->assertStatus(422)->assertJsonPath('error', 'system_role_immutable');

        $this->patchJson("/api/roles/{$salesMgrRole->id}", [
            'color' => '#EA580C',
            'description' => 'Updated display summary',
        ], $headers)->assertOk()->assertJsonPath('color', '#EA580C');

        $this->deleteJson("/api/roles/{$salesMgrRole->id}", [], $headers)
            ->assertStatus(422)
            ->assertJsonPath('error', 'system_role_protected');

        // 2. Create custom role with color & customize permissions + attach multiple roles to one user
        $custom = $this->postJson('/api/roles', [
            'name' => 'Compliance Officer',
            'description' => 'Audit + Purchase inspection',
            'color' => '#A855F7',
        ], $headers)->assertCreated();
        $customId = $custom->json('id');

        $this->patchJson("/api/roles/{$customId}", [
            'permissions' => ['audit.read', 'purchasing.read'],
        ], $headers)->assertOk();

        $invClerkRole = Role::where('slug', 'inventory_user')->firstOrFail();

        $staffRes = $this->postJson('/api/users', [
            'name' => 'Multi Role User',
            'email' => 'multi@stockly.io',
            'password' => 'Vanguard#2026Vault!',
            'role_ids' => [$invClerkRole->id, $customId],
            'permission_overrides' => [
                ['key' => 'inventory.transfers', 'effect' => 'revoke'],
            ],
        ], $headers)->assertCreated();

        $staffUser = User::with(['roles', 'permissionOverrides'])->findOrFail($staffRes->json('id'));
        $perms = $staffUser->effectivePermissions();

        // Union of inventory_user + Compliance Officer minus explicit revoke
        $this->assertContains('inventory.write', $perms);
        $this->assertContains('audit.read', $perms);
        $this->assertContains('purchasing.read', $perms);
        $this->assertNotContains('inventory.transfers', $perms);

        // 3. Filter separated staff vs customer directories
        User::create([
            'name' => 'Buyer One',
            'email' => 'buyer1@stockly.io',
            'password' => 'BuyerVault#2026!',
            'role' => UserRole::Customer,
        ]);

        $staffList = $this->getJson('/api/users?type=staff', $headers)->assertOk();
        $this->assertCount(2, $staffList->json('data'));

        $custList = $this->getJson('/api/users?type=customer', $headers)->assertOk();
        $this->assertCount(1, $custList->json('data'));
        $this->assertSame('buyer1@stockly.io', $custList->json('data.0.email'));
    }

    public function test_staff_invitation_hierarchy_and_acceptance_flows(): void
    {
        [, $saToken] = $this->seedRbacAndSuperAdmin();
        config(['services.internal_secret' => 'internal-test-secret']);

        $adminRole = Role::where('slug', 'admin')->firstOrFail();
        $salesRole = Role::where('slug', 'salesman')->firstOrFail();

        // Super Admin invites an Admin
        $saInvite = $this->postJson('/api/staff/invitations', [
            'name' => 'Ops Admin One',
            'email' => 'ops-admin@stockly.io',
            'role_ids' => [$adminRole->id],
        ], ['Authorization' => "Bearer {$saToken}"])->assertCreated();

        $saInviteUrl = $saInvite->json('invite_url');
        parse_str((string) parse_url($saInviteUrl, PHP_URL_QUERY), $q);
        $adminInviteToken = $q['token'] ?? '';
        $this->assertNotEmpty($adminInviteToken);

        $acceptAdmin = $this->postJson('/api/auth/invitations/accept', [
            'token' => $adminInviteToken,
            'password' => 'ShieldVault#2026!',
            'password_confirmation' => 'ShieldVault#2026!',
        ])->assertOk();
        $adminToken = $acceptAdmin->json('token');

        // Normal Admin CANNOT invite another Admin/Super Admin
        $this->postJson('/api/staff/invitations', [
            'name' => 'Rogue Admin',
            'email' => 'rogue@stockly.io',
            'role_ids' => [$adminRole->id],
        ], ['Authorization' => "Bearer {$adminToken}"])->assertStatus(403);

        // Normal Admin CAN invite non-admin staff (Sales Rep) & Telegram accept binds chat_id
        $repInvite = $this->postJson('/api/staff/invitations', [
            'name' => 'Sales Rep',
            'email' => 'rep@stockly.io',
            'role_ids' => [$salesRole->id],
        ], ['Authorization' => "Bearer {$adminToken}"])->assertCreated();
        parse_str((string) parse_url($repInvite->json('invite_url'), PHP_URL_QUERY), $q2);
        $repToken = $q2['token'] ?? '';

        $this->postJson('/api/auth/invitations/accept-telegram', [
            'token' => $repToken,
            'telegram_chat_id' => '99887766',
            'telegram_username' => 'sales_rep_tg',
        ], ['X-Internal-Secret' => 'internal-test-secret'])
            ->assertOk()
            ->assertJsonPath('accepted', true)
            ->assertJsonPath('user.role', 'salesman');

        $this->getJson('/api/auth/telegram-identity?chat_id=99887766', ['X-Internal-Secret' => 'internal-test-secret'])
            ->assertOk()
            ->assertJsonPath('is_staff', true)
            ->assertJsonPath('role', 'salesman');
    }

    public function test_unified_telegram_approval_login_and_no_auto_admin(): void
    {
        $this->seedRbacAndSuperAdmin();
        config(['services.internal_secret' => 'internal-test-secret']);
        config(['services.telegram.admin_chat_ids' => ['123456789']]);

        // Unlinked Telegram chat ID even if listed in env MUST NOT auto-promote to admin
        $this->getJson('/api/auth/telegram-identity?chat_id=123456789', ['X-Internal-Secret' => 'internal-test-secret'])
            ->assertOk()
            ->assertJsonPath('is_staff', false)
            ->assertJsonPath('role', 'customer');

        // 1. Create challenge
        $challenge = $this->postJson('/api/auth/telegram-login-request')->assertCreated();
        $token = $challenge->json('token');

        $this->getJson("/api/auth/telegram-login-request/{$token}")
            ->assertOk()
            ->assertJsonPath('status', 'pending');

        // Unapproved exchange rejected
        $this->postJson("/api/auth/telegram-login-request/{$token}/exchange")->assertStatus(401);

        // 2. Bot approves inside Telegram -> exchange succeeds as customer
        $this->postJson("/api/auth/telegram-login-request/{$token}/decide", [
            'decision' => 'approve',
            'telegram_chat_id' => '123456789',
            'telegram_username' => 'regular_buyer',
            'telegram_name' => 'Regular Buyer',
        ], ['X-Internal-Secret' => 'internal-test-secret'])->assertOk();

        $exchange = $this->postJson("/api/auth/telegram-login-request/{$token}/exchange")->assertOk();
        $exchange->assertJsonPath('user.role', 'customer');
        $this->assertNotEmpty($exchange->json('token'));

        // Replay exchange blocked
        $this->postJson("/api/auth/telegram-login-request/{$token}/exchange")->assertStatus(401);

        // 3. Denied request flow
        $challenge2 = $this->postJson('/api/auth/telegram-login-request')->assertCreated();
        $t2 = $challenge2->json('token');
        $this->postJson("/api/auth/telegram-login-request/{$t2}/decide", [
            'decision' => 'deny',
            'telegram_chat_id' => '123456789',
        ], ['X-Internal-Secret' => 'internal-test-secret'])->assertOk();

        $this->getJson("/api/auth/telegram-login-request/{$t2}")
            ->assertOk()
            ->assertJsonPath('status', 'denied');
        $this->postJson("/api/auth/telegram-login-request/{$t2}/exchange")->assertStatus(401);
    }

    public function test_cutluy_payment_creation_error_handling_and_raw_hmac_webhook_order_gate(): void
    {
        $this->seedRbacAndSuperAdmin();
        config(['services.cutluy.api_key' => 'ck_live_test_placeholder']);
        config(['services.cutluy.webhook_secret' => 'cutluy_whsec_test_123']);
        config(['services.cutluy.base_url' => 'https://cutluy.test']);

        $partner = Partner::create([
            'name' => 'Cambodia Buyer',
            'email' => 'buyer-kh@stockly.io',
            'country_code' => 'KH',
        ]);
        $cust = User::create([
            'name' => 'Cambodia Buyer',
            'email' => 'buyer-kh@stockly.io',
            'password' => 'CambodiaBuyer#2026!',
            'role' => UserRole::Customer,
            'partner_id' => $partner->id,
        ]);
        $custToken = $this->postJson('/api/auth/login', [
            'email' => 'buyer-kh@stockly.io',
            'password' => 'CambodiaBuyer#2026!',
        ])->assertOk()->json('token');
        $headers = ['Authorization' => "Bearer {$custToken}"];

        // Mock inventory pricing & reservation
        Http::fake([
            '*/api/v1/products/SKU-1/price*' => Http::response([
                'sku' => 'SKU-1',
                'product_name' => 'Phone (4a) Pro',
                'category_name' => 'Phones',
                'base_price' => 579,
                'unit_price' => 579,
                'discount_pct' => 0,
                'standard_price' => 300,
                'uom_name' => 'Units',
                'tax_rate' => 0,
            ], 200),
            '*/api/v1/stock/pickings/reserve' => Http::response([
                'id' => 77,
                'name' => 'WH/OUT/00077',
            ], 200),
            '*/products/*/reserve' => Http::response([
                'reserved' => true,
                'id' => 77,
                'name' => 'WH/OUT/00077',
            ], 200),
            'https://cutluy.test/v1/payments' => Http::sequence()
                ->push(['error' => 'quota_exceeded', 'message' => 'Plan limit reached'], 402)
                ->push(['error' => 'rate_limited', 'message' => 'Too fast'], 429, ['Retry-After' => '7'])
                ->push([
                    'id' => 'PUETcMUOKStjZsCb001',
                    'status' => 'pending',
                    'amount' => '579.00',
                    'currency' => 'USD',
                    'checkout_url' => 'https://cutluy.test/pay/PUETcMUOKStjZsCb001',
                    'qr_string' => '0002010102122911testKHQR6304AB12',
                ], 201),
        ]);

        // Place unpaid order (must stay draft & unpaid until payment webhook completes)
        $orderRes = $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 1,
            'auto_confirm' => false,
            'payment_state' => 'unpaid',
        ], $headers)->assertCreated();
        $orderRef = $orderRes->json('name');
        $this->assertSame('draft', $orderRes->json('state'));
        $this->assertSame('unpaid', $orderRes->json('payment_state'));

        // Explicit 402 quota_exceeded and 429 Retry-After propagation
        $this->postJson('/api/payments/cutluy/create', ['order_ref' => $orderRef], $headers)
            ->assertStatus(402)
            ->assertJsonPath('error', 'quota_exceeded');

        $rateRes = $this->postJson('/api/payments/cutluy/create', ['order_ref' => $orderRef], $headers)
            ->assertStatus(429);
        $rateRes->assertHeader('Retry-After', '7');

        // Successful KHQR creation (201)
        $createRes = $this->postJson('/api/payments/cutluy/create', ['order_ref' => $orderRef], $headers)
            ->assertCreated()
            ->assertJsonPath('payment_id', 'PUETcMUOKStjZsCb001')
            ->assertJsonPath('qr_string', '0002010102122911testKHQR6304AB12');

        $rawCompleted = json_encode([
            'event_id' => 'evt_complete_1',
            'event' => 'payment.completed',
            'data' => [
                'id' => 'PUETcMUOKStjZsCb001',
                'reference_id' => $orderRef,
                'status' => 'paid',
            ],
        ]);

        // Stale timestamp (>5 minutes) must be rejected with 401
        $staleTs = time() - 400;
        $staleSig = 't=' . $staleTs . ',v1=' . hash_hmac('sha256', "{$staleTs}.{$rawCompleted}", 'cutluy_whsec_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.completed',
            'HTTP_X_CUTLUY_SIGNATURE' => $staleSig,
        ], $rawCompleted)->assertStatus(401);

        // Invalid signature rejected with 401
        $nowTs = time();
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.completed',
            'HTTP_X_CUTLUY_SIGNATURE' => "t={$nowTs},v1=" . str_repeat('f', 64),
        ], $rawCompleted)->assertStatus(401);

        // `payment.scanned` MUST NOT confirm the order or reserve stock!
        $rawScanned = json_encode([
            'event_id' => 'evt_scan_1',
            'event' => 'payment.scanned',
            'data' => [
                'id' => 'PUETcMUOKStjZsCb001',
                'reference_id' => $orderRef,
                'status' => 'scanned',
            ],
        ]);
        $scanSig = 't=' . $nowTs . ',v1=' . hash_hmac('sha256', "{$nowTs}.{$rawScanned}", 'cutluy_whsec_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.scanned',
            'HTTP_X_CUTLUY_SIGNATURE' => $scanSig,
        ], $rawScanned)->assertOk();

        $orderAfterScan = SaleOrder::where('name', $orderRef)->firstOrFail();
        $this->assertSame('draft', $orderAfterScan->state->value);
        $this->assertNotSame('paid', $orderAfterScan->payment_state);

        // `payment.completed` confirms the order & reserves stock cleanly, and replay is idempotent
        $compSig = 't=' . $nowTs . ',v1=' . hash_hmac('sha256', "{$nowTs}.{$rawCompleted}", 'cutluy_whsec_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.completed',
            'HTTP_X_CUTLUY_SIGNATURE' => $compSig,
        ], $rawCompleted)->assertOk();

        // Duplicate delivery of exact same event_id succeeds without double-confirming
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.completed',
            'HTTP_X_CUTLUY_SIGNATURE' => $compSig,
        ], $rawCompleted)->assertOk();

        $orderAfterPaid = SaleOrder::where('name', $orderRef)->firstOrFail();
        $this->assertSame('sale', $orderAfterPaid->state->value);
        $this->assertSame('paid', $orderAfterPaid->payment_state);
        $this->assertSame('WH/OUT/00077', $orderAfterPaid->picking_ref);
    }

    public function test_stripe_rejects_live_keys_and_accepts_sandbox_only(): void
    {
        [, $saToken] = $this->seedRbacAndSuperAdmin();
        config(['services.stripe.secret_key' => 'sk_live_forbidden_key']);

        Http::fake([
            '*/api/v1/products/SKU-1/price*' => Http::response([
                'sku' => 'SKU-1',
                'product_name' => 'Phone (4a) Pro',
                'category_name' => 'Phones',
                'base_price' => 579,
                'unit_price' => 579,
                'discount_pct' => 0,
                'standard_price' => 300,
                'uom_name' => 'Units',
                'tax_rate' => 0,
            ], 200),
        ]);

        $orderRes = $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 1,
            'customer_name' => 'Sandbox Customer',
            'auto_confirm' => false,
        ], ['Authorization' => "Bearer {$saToken}"])->assertCreated();

        $this->postJson('/api/payments/stripe/checkout', [
            'order_ref' => $orderRes->json('name'),
        ], ['Authorization' => "Bearer {$saToken}"])
            ->assertStatus(422)
            ->assertJsonPath('errors.payment.0', 'Stockly permits Stripe Sandbox test keys (sk_test_...) only in demo mode. Live keys are blocked.');
    }

    public function test_session_deduplication_and_revoke_others(): void
    {
        [$superAdmin] = $this->seedRbacAndSuperAdmin();

        // Repeated logins with same user-agent deduplicate into a single active session
        $login1 = $this->postJson('/api/auth/login', [
            'email' => $superAdmin->email,
            'password' => 'SuperAdminVault#2026!',
        ], ['User-Agent' => 'Mozilla/5.0 (Macintosh) Chrome/130'])->assertOk();

        $login2 = $this->postJson('/api/auth/login', [
            'email' => $superAdmin->email,
            'password' => 'SuperAdminVault#2026!',
        ], ['User-Agent' => 'Mozilla/5.0 (Macintosh) Chrome/130'])->assertOk();

        // Old token from same browser was automatically revoked
        $this->getJson('/api/auth/me', ['Authorization' => 'Bearer ' . $login1->json('token')])
            ->assertStatus(401);

        // Login from a different device adds a distinct session (total = 2)
        $login3 = $this->postJson('/api/auth/login', [
            'email' => $superAdmin->email,
            'password' => 'SuperAdminVault#2026!',
        ], ['User-Agent' => 'Mozilla/5.0 (iPhone) Safari/605'])->assertOk();

        $sessions = $this->getJson('/api/account/sessions', [
            'Authorization' => 'Bearer ' . $login3->json('token'),
        ])->assertOk()->json('data');

        $this->assertCount(2, $sessions);

        // Revoke all other active sessions
        $this->postJson('/api/account/sessions/revoke-others', [], [
            'Authorization' => 'Bearer ' . $login3->json('token'),
        ])->assertOk()->assertJsonPath('revoked_count', 1);

        $this->getJson('/api/auth/me', ['Authorization' => 'Bearer ' . $login2->json('token')])
            ->assertStatus(401);
        $this->getJson('/api/auth/me', ['Authorization' => 'Bearer ' . $login3->json('token')])
            ->assertOk();
    }

    public function test_multi_role_telegram_identity_promotes_customer_plus_admin_to_ops(): void
    {
        $this->seedRbacAndSuperAdmin();
        config(['services.internal_secret' => 'internal-test-secret']);

        $partner = Partner::create([
            'name' => 'Hybrid Admin',
            'email' => 'hybrid@stockly.io',
            'country_code' => 'US',
            'telegram_chat_id' => '777888999',
            'telegram_username' => 'hybridadmin',
        ]);

        // Even if user's primary column was customer, having Operations Administrator in roles pivot grants staff + admin
        $user = User::create([
            'name' => 'Hybrid Admin',
            'email' => 'hybrid@stockly.io',
            'password' => 'HybridAdmin#2026!',
            'role' => UserRole::Customer,
            'partner_id' => null, // Tests automatic email-to-partner binding
        ]);

        $custRole = Role::where('slug', 'customer')->firstOrFail();
        $adminRole = Role::where('slug', 'admin')->firstOrFail();
        $user->roles()->sync([$custRole->id, $adminRole->id]);

        $idRes = $this->getJson('/api/auth/telegram-identity?chat_id=777888999', [
            'X-Internal-Secret' => 'internal-test-secret',
        ])->assertOk();

        $idRes->assertJsonPath('linked', true);
        $idRes->assertJsonPath('is_staff', true);
        $idRes->assertJsonPath('role', 'admin');
        $this->assertContains('orders.read', $idRes->json('permissions'));
        $this->assertContains('reports.read', $idRes->json('permissions'));
    }

    public function test_redis_cart_persistence_guest_merge_and_stats(): void
    {
        [$superAdmin, $saToken] = $this->seedRbacAndSuperAdmin();

        // 1. Guest adds item to cart
        $guestHdrs = ['X-Cart-Guest-Id' => 'guest_test_abc12345'];
        $this->putJson('/api/cart', [
            'items' => [
                ['sku' => 'SKU-1', 'name' => 'Phone (4a) Pro', 'price' => 579, 'maxQty' => 10, 'categoryName' => 'Phones', 'quantity' => 2],
            ],
        ], $guestHdrs)->assertOk()->assertJsonPath('items.0.quantity', 2);

        $this->getJson('/api/cart', $guestHdrs)
            ->assertOk()
            ->assertJsonPath('items.0.sku', 'SKU-1');

        // 2. When authenticated user fetches cart with guest header, guest items merge into user cart cleanly
        $this->getJson('/api/cart', [
            'Authorization' => "Bearer {$saToken}",
            'X-Cart-Guest-Id' => 'guest_test_abc12345',
        ])->assertOk()->assertJsonPath('items.0.quantity', 2);

        // Guest cart was unlinked after merge; user cart retains item
        $this->getJson('/api/cart', $guestHdrs)->assertOk()->assertJsonCount(0, 'items');
        $this->getJson('/api/cart', ['Authorization' => "Bearer {$saToken}"])
            ->assertOk()
            ->assertJsonCount(1, 'items');

        // Updating cart with empty array clears it cleanly without 422
        $this->putJson('/api/cart', ['items' => []], ['Authorization' => "Bearer {$saToken}"])
            ->assertOk()
            ->assertJsonCount(0, 'items');

        // Clear cart endpoint works explicitly
        $this->deleteJson('/api/cart', [], ['Authorization' => "Bearer {$saToken}"])
            ->assertOk()
            ->assertJsonPath('cleared', true);

        // 3. Redis stats telemetry endpoint returns configured TTL policies
        $this->getJson('/api/settings/redis-stats', ['Authorization' => "Bearer {$saToken}"])
            ->assertOk()
            ->assertJsonStructure(['connected', 'hit_rate_pct', 'rbac_epoch', 'ttl_policies']);
    }
}
