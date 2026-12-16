<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\AuthToken;
use App\Models\Partner;
use App\Models\Permission;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\DataMasker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class Lab2SecurityDataFlowTest extends TestCase
{
    use RefreshDatabase;

    private function createUserWithToken(UserRole $role, string $email, ?Partner $partner = null): array
    {
        $partner ??= Partner::create([
            'name' => ucfirst($role->value) . ' Partner',
            'email' => $email,
            'phone' => '+855-12-888-999',
            'street' => '456 Monivong Blvd',
            'zip' => '120207',
            'vat' => 'KH88776655',
            'country_code' => 'KH',
            'partner_type' => 'customer',
        ]);

        $user = User::create([
            'name' => ucfirst($role->value) . ' User',
            'email' => $email,
            'password' => 'StocklyLab2#2026!',
            'role' => $role,
            'partner_id' => $partner->id,
        ]);

        $plain = 'stk_lab2_' . bin2hex(random_bytes(16));
        AuthToken::create([
            'user_id' => $user->id,
            'name' => 'lab2-test',
            'token_hash' => hash('sha256', $plain),
            'expires_at' => now()->addHour(),
        ]);

        return [$user, $partner, $plain];
    }

    public function test_invalid_missing_malformed_expired_and_revoked_tokens_return_401(): void
    {
        $this->seed();
        [, , $validToken] = $this->createUserWithToken(UserRole::Admin, 'token-admin@stockly.io');

        // 1. Missing Authorization header
        $this->getJson('/api/orders')->assertStatus(401)->assertJsonPath('error', 'unauthenticated');
        $this->getJson('/api/partners')->assertStatus(401)->assertJsonPath('error', 'unauthenticated');
        $this->getJson('/api/partners/1')->assertStatus(401)->assertJsonPath('error', 'unauthenticated');

        // 2. Malformed Authorization headers
        $this->getJson('/api/orders', ['Authorization' => 'Basic dGVzdDp0ZXN0'])
            ->assertStatus(401)
            ->assertJsonPath('error', 'unauthenticated');
        $this->getJson('/api/orders', ['Authorization' => 'Bearer '])
            ->assertStatus(401);

        // 3. Forged / unknown Bearer token
        $this->getJson('/api/orders', ['Authorization' => 'Bearer stk_forged_invalid_token_12345'])
            ->assertStatus(401)
            ->assertJsonPath('error', 'invalid_or_expired_token');

        // 4. Expired token
        $user = User::where('email', 'token-admin@stockly.io')->firstOrFail();
        $expiredPlain = 'stk_expired_' . bin2hex(random_bytes(12));
        AuthToken::create([
            'user_id' => $user->id,
            'name' => 'expired',
            'token_hash' => hash('sha256', $expiredPlain),
            'expires_at' => now()->subMinute(),
        ]);
        $this->getJson('/api/orders', ['Authorization' => "Bearer {$expiredPlain}"])
            ->assertStatus(401)
            ->assertJsonPath('error', 'invalid_or_expired_token');

        // 5. Revoked token after logout
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$validToken}"])->assertOk();
        $this->postJson('/api/auth/logout', [], ['Authorization' => "Bearer {$validToken}"])->assertOk();
        $this->getJson('/api/orders', ['Authorization' => "Bearer {$validToken}"])
            ->assertStatus(401)
            ->assertJsonPath('error', 'invalid_or_expired_token');
    }

    public function test_unauthorized_access_rbac_bola_and_opa_revoke_return_403(): void
    {
        $this->seed();
        Queue::fake();
        Http::fake(['*' => Http::response(['reserved' => true, 'price' => 120, 'unit_price' => 120], 200)]);

        [, , $custAToken] = $this->createUserWithToken(UserRole::Customer, 'lab2-cust-a@example.com');
        [, , $custBToken] = $this->createUserWithToken(UserRole::Customer, 'lab2-cust-b@example.com');
        [$viewerUser, , $viewerToken] = $this->createUserWithToken(UserRole::Viewer, 'lab2-viewer@stockly.io');

        // Customer A creates an order
        $orderRes = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Authorization' => "Bearer {$custAToken}",
        ])->assertCreated();
        $orderRef = (string) $orderRes->json('name');

        // Customer cannot access customer directory (/api/partners)
        $this->getJson('/api/partners', ['Authorization' => "Bearer {$custAToken}"])->assertStatus(403);
        $this->postJson('/api/partners', ['name' => 'Unauthorized Partner'], ['Authorization' => "Bearer {$custAToken}"])->assertStatus(403);
        $this->getJson('/api/partners/1', ['Authorization' => "Bearer {$custAToken}"])->assertStatus(403);

        // Customer B cannot read or cancel Customer A's order (BOLA/IDOR)
        $this->getJson("/api/orders/{$orderRef}", ['Authorization' => "Bearer {$custBToken}"])->assertStatus(403);
        $this->postJson("/api/orders/{$orderRef}/cancel", [], ['Authorization' => "Bearer {$custBToken}"])->assertStatus(403);

        // Staff viewer has orders.read, lacks orders.write -> blocked on write endpoints
        $this->getJson("/api/orders/{$orderRef}", ['Authorization' => "Bearer {$viewerToken}"])->assertOk();
        $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Authorization' => "Bearer {$viewerToken}",
        ])->assertStatus(403);
        $this->postJson('/api/partners', ['name' => 'Blocked Viewer Partner'], [
            'Authorization' => "Bearer {$viewerToken}",
        ])->assertStatus(403);
        $this->postJson("/api/orders/{$orderRef}/cancel", [], [
            'Authorization' => "Bearer {$viewerToken}",
        ])->assertStatus(403);

        // Explicit OPA permission revoke removes read access even for staff
        $ordersReadPerm = Permission::where('key', 'orders.read')->firstOrFail();
        $viewerUser->permissionOverrides()->attach($ordersReadPerm->id, ['effect' => 'revoke']);
        $viewerUser->invalidateRbacCache();

        $this->getJson('/api/orders', ['Authorization' => "Bearer {$viewerToken}"])->assertStatus(403);
        $this->getJson("/api/orders/{$orderRef}", ['Authorization' => "Bearer {$viewerToken}"])->assertStatus(403);
    }

    public function test_malformed_input_returns_422_and_sql_injection_payloads_are_safely_parameterized(): void
    {
        $this->seed();
        Queue::fake();
        Http::fake(['*' => Http::response(['reserved' => true, 'price' => 100, 'unit_price' => 100], 200)]);

        [, $partner, $adminToken] = $this->createUserWithToken(UserRole::Admin, 'sqli-admin@stockly.io');
        $headers = ['Authorization' => "Bearer {$adminToken}"];

        // Create a valid order so table is non-empty before SQLi attempts
        $this->postJson('/api/orders', [
            'partner_id' => $partner->id,
            'sku' => 'SKU-1',
            'quantity' => 1,
        ], $headers)->assertCreated();

        $partnerCountBefore = Partner::count();
        $orderCountBefore = SaleOrder::count();

        // Malformed partner inputs -> 422
        $this->postJson('/api/partners', [], $headers)->assertStatus(422);
        $this->postJson('/api/partners', [
            'name' => 'Bad Email Corp',
            'email' => 'not-an-email',
            'partner_type' => 'supervillain',
            'credit_limit' => -50,
        ], $headers)->assertStatus(422);

        // Malformed order inputs -> 422
        $this->postJson('/api/orders', [], $headers)->assertStatus(422);
        $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => -5], $headers)->assertStatus(422);
        $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 99999], $headers)->assertStatus(422);
        $this->postJson('/api/orders', ['partner_id' => 999999, 'sku' => 'SKU-1', 'quantity' => 1], $headers)->assertStatus(422);
        $this->postJson('/api/orders', ['lines' => 'not-an-array'], $headers)->assertStatus(422);

        // SQL injection payloads in search queries must not bypass filters or drop tables
        $sqliPayloads = [
            "' OR '1'='1' --",
            "'; DROP TABLE sale_orders; --",
            "1' UNION SELECT null, null, null --",
        ];
        foreach ($sqliPayloads as $payload) {
            $pRes = $this->getJson('/api/partners?search=' . urlencode($payload), $headers)->assertOk();
            $this->assertCount(0, $pRes->json('data'));

            $oRes = $this->getJson('/api/orders?search=' . urlencode($payload), $headers)->assertOk();
            $this->assertCount(0, $oRes->json('data'));
        }

        $this->assertSame($partnerCountBefore, Partner::count());
        $this->assertSame($orderCountBefore, SaleOrder::count());
    }

    public function test_repeated_requests_enforce_rate_limits_429_and_idempotency(): void
    {
        $this->seed();
        Queue::fake();
        Http::fake(['*' => Http::response(['reserved' => true, 'price' => 100, 'unit_price' => 100], 200)]);

        [, , $adminToken] = $this->createUserWithToken(UserRole::Admin, 'rate-admin@stockly.io');
        $headers = ['Authorization' => "Bearer {$adminToken}"];

        // 1. Idempotency-Key prevents duplicate orders on repeated POST /api/orders
        $ordersBefore = SaleOrder::count();
        $first = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], $headers + [
            'Idempotency-Key' => 'lab2-idem-key-001',
        ])->assertCreated();
        $second = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], $headers + [
            'Idempotency-Key' => 'lab2-idem-key-001',
        ])->assertCreated();
        $this->assertSame($first->json('name'), $second->json('name'));
        $this->assertSame($ordersBefore + 1, SaleOrder::count());

        // 2. Forgot-password throttle (5/min) -> 6th returns 429 with Retry-After
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/forgot-password', ['email' => 'nobody@example.com'])->assertOk();
        }
        $forgot429 = $this->postJson('/api/auth/forgot-password', ['email' => 'nobody@example.com']);
        $forgot429->assertStatus(429);
        $this->assertNotNull($forgot429->headers->get('Retry-After'));

        // 3. Public CRM lead capture throttle (10/min) -> 11th returns 429
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/public/crm/leads', [
                'name' => "Lead Inquiry {$i}",
                'contact_name' => "Lead Contact {$i}",
                'email_from' => "lead{$i}@example.com",
            ])->assertCreated();
        }
        $this->postJson('/api/public/crm/leads', [
            'name' => 'Lead Inquiry 11',
            'contact_name' => 'Lead Contact 11',
            'email_from' => 'lead11@example.com',
        ])->assertStatus(429);

        // 4. Authenticated API group throttle (120/min; 2 POST /api/orders above + 118 GET /api/orders = 120) -> 121st returns 429
        for ($i = 0; $i < 118; $i++) {
            $this->getJson('/api/orders', $headers)->assertOk();
        }
        $orders429 = $this->getJson('/api/orders', $headers);
        $orders429->assertStatus(429);
        $this->assertNotNull($orders429->headers->get('Retry-After'));

        // Per-user isolation: a second authenticated user from the same IP is unaffected and gets 200
        [, , $secondAdminToken] = $this->createUserWithToken(UserRole::Admin, 'rate-admin-2@stockly.io');
        $this->getJson('/api/orders', ['Authorization' => "Bearer {$secondAdminToken}"])->assertOk();
    }

    public function test_sensitive_fields_are_masked_in_responses_and_secrets_are_redacted(): void
    {
        $this->seed();
        Queue::fake();
        Http::fake(['*' => Http::response(['reserved' => true, 'price' => 250, 'unit_price' => 250], 200)]);

        [, , $adminToken] = $this->createUserWithToken(UserRole::Admin, 'mask-admin@stockly.io');
        [, , $viewerToken] = $this->createUserWithToken(UserRole::Viewer, 'mask-viewer@stockly.io');

        // Create partner with full sensitive PII
        $createRes = $this->postJson('/api/partners', [
            'name' => 'Sophea Chea',
            'email' => 'sophea.chea@phnompenh.kh',
            'phone' => '+855-12-867-5309',
            'street' => '789 Preah Norodom Blvd',
            'zip' => '120101',
            'city' => 'Phnom Penh',
            'country_code' => 'KH',
            'vat' => 'KH99887766',
        ], ['Authorization' => "Bearer {$adminToken}"])->assertCreated();

        $partnerId = (int) $createRes->json('id');
        $rawBody = $createRes->getContent() ?: '';

        $createRes->assertJsonPath('pii_masked', true);
        $this->assertSame('so***@phnompenh.kh', $createRes->json('email'));
        $this->assertSame('+***-**-***-5309', $createRes->json('phone'));
        $this->assertSame('KH******66', $createRes->json('vat'));
        $this->assertSame('12***', $createRes->json('zip'));
        $this->assertStringNotContainsString('sophea.chea@phnompenh.kh', $rawBody);
        $this->assertStringNotContainsString('867-5309', $rawBody);
        $this->assertStringNotContainsString('789 Preah Norodom Blvd', $rawBody);
        $this->assertStringNotContainsString('KH99887766', $rawBody);

        // Listing partners also masks PII by default
        $listRes = $this->getJson('/api/partners?search=sophea.chea', ['Authorization' => "Bearer {$adminToken}"])->assertOk();
        $this->assertSame('so***@phnompenh.kh', $listRes->json('data.0.email'));
        $this->assertTrue((bool) $listRes->json('data.0.pii_masked'));

        // Customer order response masks embedded partner PII and omits internal margin_total
        $custPartner = Partner::findOrFail($partnerId);
        [, , $custToken] = $this->createUserWithToken(UserRole::Customer, 'sophea.chea@phnompenh.kh', $custPartner);

        $custOrder = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Authorization' => "Bearer {$custToken}",
        ])->assertCreated();
        $custOrderJson = $custOrder->json();
        $this->assertArrayNotHasKey('margin_total', $custOrderJson);
        $this->assertSame('so***@phnompenh.kh', $custOrder->json('partner.email'));
        $this->assertTrue((bool) $custOrder->json('partner.pii_masked'));

        // Staff order response includes margin_total while keeping partner PII masked
        $orderName = (string) $custOrder->json('name');
        $staffOrder = $this->getJson("/api/orders/{$orderName}", ['Authorization' => "Bearer {$adminToken}"])->assertOk();
        $this->assertArrayHasKey('margin_total', $staffOrder->json());
        $this->assertSame('so***@phnompenh.kh', $staffOrder->json('partner.email'));

        // Explicit unmask requires orders.write / users.manage and records an audit log entry
        $this->getJson("/api/partners/{$partnerId}?unmask=1", ['Authorization' => "Bearer {$viewerToken}"])
            ->assertStatus(403);

        $unmasked = $this->getJson("/api/partners/{$partnerId}?unmask=1", ['Authorization' => "Bearer {$adminToken}"])
            ->assertOk();
        $unmasked->assertJsonPath('pii_masked', false);
        $unmasked->assertJsonPath('email', 'sophea.chea@phnompenh.kh');
        $this->assertTrue(
            AuditLog::where('action', 'partner.pii_unmasked')->where('target_id', (string) $partnerId)->exists()
        );

        // Log/error redaction masks Telegram tokens, Stripe keys, webhook secrets, and Bearer tokens
        $dirtyError = 'POST https://api.telegram.org/bot123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcd/sendMessage failed with Bearer tok_secret_xyz123 and sk_test_51ABC999XYZ whsec_secret123';
        $cleanError = DataMasker::maskSecretInText($dirtyError);
        $this->assertStringNotContainsString('123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcd', $cleanError);
        $this->assertStringNotContainsString('tok_secret_xyz123', $cleanError);
        $this->assertStringNotContainsString('sk_test_51ABC999XYZ', $cleanError);
        $this->assertStringNotContainsString('whsec_secret123', $cleanError);
        $this->assertStringContainsString('bot[REDACTED]', $cleanError);
        $this->assertStringContainsString('Bearer [REDACTED]', $cleanError);
    }

    public function test_swagger_and_openapi_are_not_exposed_on_laravel_backend(): void
    {
        $this->get('/api/docs')->assertStatus(404);
        $this->get('/docs')->assertStatus(404);
        $this->get('/swagger')->assertStatus(404);
        $this->get('/api/openapi.yaml')->assertStatus(404);
        $this->get('/openapi.yaml')->assertStatus(404);
    }
}
