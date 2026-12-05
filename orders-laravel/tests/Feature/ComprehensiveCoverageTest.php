<?php

namespace Tests\Feature;

use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Mail\StocklyPlainMail;
use App\Models\AuthToken;
use App\Models\Partner;
use App\Models\PaymentTransaction;
use App\Models\SaleOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ComprehensiveCoverageTest extends TestCase
{
    use RefreshDatabase;

    private function createStaffToken(UserRole $role = UserRole::Admin, string $email = 'staff@stockly.io'): string
    {
        $partner = Partner::create([
            'name' => 'Staff User',
            'email' => $email,
            'country_code' => 'US',
            'segment' => 'men',
        ]);
        User::create([
            'name' => 'Staff User',
            'email' => $email,
            'password' => 'StrongStaff#2026!',
            'role' => $role,
            'partner_id' => $partner->id,
            'is_active' => true,
        ]);

        $res = $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => 'StrongStaff#2026!',
        ])->assertOk();

        return (string) $res->json('token');
    }

    public function test_send_quotation_delivers_itemized_email_and_telegram_with_delivery_status(): void
    {
        Http::fake([
            '*/products/SKU-1' => Http::response(['sku' => 'SKU-1', 'name' => 'Phone (3a) Pro', 'price' => 459.00, 'category_name' => 'Phones'], 200),
            '*/api/v1/products/SKU-1/price*' => Http::response(['unit_price' => 459.00, 'discount_pct' => 0], 200),
            'https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 99]], 200),
        ]);
        config()->set('services.telegram.token', '123456:TEST_BOT_TOKEN');
        config()->set('mail.default', 'array');

        $staffToken = $this->createStaffToken(UserRole::SalesManager, 'sales@stockly.io');

        $buyerPartner = Partner::create([
            'name' => 'Sora Sok',
            'email' => 'sora@example.com',
            'telegram_chat_id' => '555111222',
            'country_code' => 'KH',
            'segment' => 'women',
        ]);

        $created = $this->postJson('/api/orders', [
            'partner_id' => $buyerPartner->id,
            'sku' => 'SKU-1',
            'quantity' => 2,
            'auto_confirm' => false,
            'payment_state' => 'unpaid',
        ], ['Authorization' => "Bearer {$staffToken}"])->assertCreated();

        $orderRef = (string) $created->json('name');

        // Send quotation from draft -> sent
        $sent = $this->postJson("/api/orders/{$orderRef}/send-quotation", [], [
            'Authorization' => "Bearer {$staffToken}",
        ])->assertOk();

        $sent->assertJsonPath('state', 'sent');
        $sent->assertJsonPath('delivery.email_status', 'sent');
        $sent->assertJsonPath('delivery.email_recipient', 'sora@example.com');
        $sent->assertJsonPath('delivery.telegram_status', 'sent');
        $sent->assertJsonPath('delivery.telegram_chat_id', '555111222');

        // Verify itemized quotation email & Telegram message were logged
        $this->assertDatabaseHas('mail_messages', [
            'channel' => 'email',
            'recipient' => 'sora@example.com',
            'status' => 'sent',
        ]);
        $this->assertDatabaseHas('mail_messages', [
            'channel' => 'telegram',
            'recipient' => '555111222',
            'status' => 'sent',
        ]);

        // Resending from sent state is allowed
        $this->postJson("/api/orders/{$orderRef}/send-quotation", [], [
            'Authorization' => "Bearer {$staffToken}",
        ])->assertOk();

        // Confirmed/cancelled orders cannot be sent as quotations
        $order = SaleOrder::where('name', $orderRef)->firstOrFail();
        $order->state = OrderStatus::Cancel;
        $order->save();

        $this->postJson("/api/orders/{$orderRef}/send-quotation", [], [
            'Authorization' => "Bearer {$staffToken}",
        ])->assertStatus(422);
    }

    public function test_bot_internal_payment_status_enforces_telegram_chat_id_ownership(): void
    {
        config()->set('services.internal_secret', 'test-internal-secret');

        $partnerA = Partner::create([
            'name' => 'Buyer A',
            'email' => 'buyera@example.com',
            'telegram_chat_id' => '111000111',
            'country_code' => 'US',
            'segment' => 'men',
        ]);

        $order = SaleOrder::create([
            'name' => 'SO09001',
            'partner_id' => $partnerA->id,
            'state' => OrderStatus::Draft,
            'delivery_status' => 'pending',
            'payment_state' => 'unpaid',
            'amount_untaxed' => 99.00,
            'amount_tax' => 0,
            'amount_total' => 99.00,
            'source' => 'telegram',
        ]);

        // Matching telegram_chat_id succeeds
        $this->getJson("/api/payments/status/{$order->name}?telegram_chat_id=111000111", [
            'X-Internal-Secret' => 'test-internal-secret',
        ])->assertOk()->assertJsonPath('order_name', 'SO09001');

        // Different telegram_chat_id is blocked (BOLA protection)
        $this->getJson("/api/payments/status/{$order->name}?telegram_chat_id=999888777", [
            'X-Internal-Secret' => 'test-internal-secret',
        ])->assertStatus(403);
    }

    public function test_cutluy_webhook_replay_invalid_hmac_scanned_and_expired_handling(): void
    {
        config()->set('services.cutluy.webhook_secret', 'whsec_cutluy_test_123');

        $partner = Partner::create([
            'name' => 'KHQR Buyer',
            'email' => 'khqr@example.com',
            'country_code' => 'KH',
            'segment' => 'women',
        ]);
        $order = SaleOrder::create([
            'name' => 'SO09002',
            'partner_id' => $partner->id,
            'state' => OrderStatus::Draft,
            'delivery_status' => 'pending',
            'payment_state' => 'pending',
            'amount_untaxed' => 49.00,
            'amount_tax' => 0,
            'amount_total' => 49.00,
            'source' => 'web',
        ]);
        PaymentTransaction::create([
            'sale_order_id' => $order->id,
            'provider' => 'cutluy',
            'provider_payment_id' => 'CL_PAY_002',
            'idempotency_key' => 'idem_cl_002',
            'status' => 'pending',
            'amount' => 49.00,
            'currency' => 'USD',
        ]);

        $raw = json_encode(['id' => 'CL_PAY_002', 'reference_id' => 'SO09002', 'status' => 'scanned']);

        // 1. Invalid HMAC rejected with 401
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.scanned',
            'HTTP_X_CUTLUY_SIGNATURE' => 't=' . time() . ',v1=' . str_repeat('a', 64),
        ], $raw)->assertStatus(401);

        // 2. Stale timestamp (>5 minutes) rejected with 401
        $oldTs = (string) (time() - 400);
        $oldSig = hash_hmac('sha256', "{$oldTs}.{$raw}", 'whsec_cutluy_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.scanned',
            'HTTP_X_CUTLUY_SIGNATURE' => "t={$oldTs},v1={$oldSig}",
        ], $raw)->assertStatus(401);

        // 3. Valid `payment.scanned` updates tx status to scanned and NEVER confirms order
        $nowTs = (string) time();
        $sig = hash_hmac('sha256', "{$nowTs}.{$raw}", 'whsec_cutluy_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.scanned',
            'HTTP_X_CUTLUY_SIGNATURE' => "t={$nowTs},v1={$sig}",
        ], $raw)->assertOk();

        $order->refresh();
        $this->assertEquals(OrderStatus::Draft, $order->state);
        $this->assertNotEquals('paid', $order->payment_state);
        $this->assertDatabaseHas('payment_transactions', [
            'provider_payment_id' => 'CL_PAY_002',
            'status' => 'scanned',
        ]);

        // 4. Valid `payment.expired` marks order payment_state=expired while staying draft
        $expRaw = json_encode(['id' => 'CL_PAY_002', 'reference_id' => 'SO09002', 'status' => 'expired']);
        $expSig = hash_hmac('sha256', "{$nowTs}.{$expRaw}", 'whsec_cutluy_test_123');
        $this->call('POST', '/api/webhooks/cutluy', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_CUTLUY_EVENT' => 'payment.expired',
            'HTTP_X_CUTLUY_SIGNATURE' => "t={$nowTs},v1={$expSig}",
        ], $expRaw)->assertOk();

        $order->refresh();
        $this->assertEquals(OrderStatus::Draft, $order->state);
        $this->assertEquals('expired', $order->payment_state);
    }

    public function test_strong_password_policy_and_token_only_password_reset(): void
    {
        // Weak password rejected on registration
        $this->postJson('/api/auth/register', [
            'name' => 'Weak User',
            'email' => 'weak@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
        ])->assertStatus(422);

        // Valid strong registration succeeds
        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Elena Vance',
            'email' => 'elena.reset@example.com',
            'password' => 'K9#mP2!xQ7vL26',
            'password_confirmation' => 'K9#mP2!xQ7vL26',
        ])->assertCreated();
        $oldToken = (string) $reg->json('token');

        // Create a reset token directly and verify token-only verify + reset flow
        $plainReset = bin2hex(random_bytes(32));
        DB::table('password_reset_tokens')->insert([
            'email' => 'elena.reset@example.com',
            'token' => hash('sha256', $plainReset),
            'created_at' => now(),
        ]);

        $this->getJson('/api/auth/reset-password/verify?token=' . $plainReset)
            ->assertOk()
            ->assertJsonPath('valid', true);

        // Reset password using ONLY token + new strong password (no email field required)
        $this->postJson('/api/auth/reset-password', [
            'token' => $plainReset,
            'password' => 'BrandNewPass#2026!',
            'password_confirmation' => 'BrandNewPass#2026!',
        ])->assertOk();

        // Previous session token must now be revoked
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$oldToken}"])->assertStatus(401);

        // Reusing single-use token must fail
        $this->postJson('/api/auth/reset-password', [
            'token' => $plainReset,
            'password' => 'AnotherStrong#2026!',
            'password_confirmation' => 'AnotherStrong#2026!',
        ])->assertStatus(422);

        // New password works for login
        $this->postJson('/api/auth/login', [
            'email' => 'elena.reset@example.com',
            'password' => 'BrandNewPass#2026!',
        ])->assertOk();
    }

    public function test_welcome_receipt_cancellation_and_invoice_emails(): void
    {
        Mail::fake();

        // 1. Customer registration sends Welcome email
        $this->postJson('/api/auth/register', [
            'name' => 'Marcus Lee',
            'email' => 'marcus.welcome@example.com',
            'password' => 'Z8#kQ4!wP9mX26',
            'password_confirmation' => 'Z8#kQ4!wP9mX26',
        ])->assertCreated();

        Mail::assertSent(StocklyPlainMail::class, fn ($m) => $m->hasTo('marcus.welcome@example.com') && str_contains($m->mailSubject, 'Welcome to Stockly'));

        // 2. Payment fulfillment sends Payment Receipt email
        $partner = Partner::where('email', 'marcus.welcome@example.com')->firstOrFail();
        $order = SaleOrder::create([
            'name' => 'SO09050',
            'partner_id' => $partner->id,
            'state' => OrderStatus::Draft,
            'amount_untaxed' => 199.00,
            'amount_tax' => 0,
            'amount_total' => 199.00,
        ]);
        $order->lines()->create([
            'sku' => 'SKU-4',
            'product_name' => 'Ear (a)',
            'product_uom_qty' => 1,
            'price_unit' => 199.00,
            'price_subtotal' => 199.00,
            'price_total' => 199.00,
        ]);

        Http::fake([
            '*/products/*/reserve' => Http::response(['reserved' => true], 200),
            '*/products/*/release' => Http::response(['released' => true], 200),
            '*' => Http::response(['ok' => true], 200),
        ]);

        $tx = PaymentTransaction::create([
            'sale_order_id' => $order->id,
            'provider' => 'stripe',
            'provider_payment_id' => 'pi_receipt_test_1',
            'idempotency_key' => 'idem_receipt_1',
            'status' => 'pending',
            'amount' => 199.00,
            'currency' => 'USD',
        ]);

        \App\Jobs\ProcessPaymentWebhookJob::fulfillTransaction($tx, app(\App\Services\OrderService::class));

        Mail::assertSent(StocklyPlainMail::class, fn ($m) => $m->hasTo('marcus.welcome@example.com') && str_contains($m->mailSubject, 'Payment Receipt: SO09050'));

        // 3. Invoice post + manual send + pay send invoice & paid receipt emails
        $adminToken = $this->createStaffToken(UserRole::SuperAdmin, 'billing.admin@example.com');

        $invRes = $this->postJson('/api/orders/SO09050/invoice', [], [
            'Authorization' => "Bearer {$adminToken}",
        ])->assertCreated();
        $invId = (int) $invRes->json('id');

        $this->postJson("/api/invoices/{$invId}/post", [], ['Authorization' => "Bearer {$adminToken}"])->assertOk();
        Mail::assertSent(StocklyPlainMail::class, fn ($m) => $m->hasTo('marcus.welcome@example.com') && str_contains($m->mailSubject, 'Invoice Ready:'));

        $this->postJson("/api/invoices/{$invId}/send", [], ['Authorization' => "Bearer {$adminToken}"])
            ->assertOk()
            ->assertJsonPath('sent', true);

        $this->postJson("/api/invoices/{$invId}/pay", ['payment_method' => 'card'], ['Authorization' => "Bearer {$adminToken}"])->assertOk();
        Mail::assertSent(StocklyPlainMail::class, fn ($m) => $m->hasTo('marcus.welcome@example.com') && str_contains($m->mailSubject, 'Invoice Paid Receipt:'));

        // 4. Order cancellation sends cancellation notice email
        $this->postJson('/api/orders/SO09050/cancel', ['reason' => 'Customer requested refund'], ['Authorization' => "Bearer {$adminToken}"])->assertOk();
        Mail::assertSent(StocklyPlainMail::class, fn ($m) => $m->hasTo('marcus.welcome@example.com') && str_contains($m->mailSubject, 'Order Cancelled: SO09050'));
    }

    public function test_stripe_strict_verification_non_success_webhooks_and_idempotency(): void
    {
        Mail::fake();
        config([
            'services.stripe.secret_key' => 'sk_test_mock_key_123',
            'services.stripe.publishable_key' => 'pk_test_mock_key_123',
            'services.stripe.webhook_secret' => 'whsec_test_stripe_123',
        ]);

        Http::fake([
            '*/products/SKU-1' => Http::response(['sku' => 'SKU-1', 'name' => 'Phone (4a) Pro', 'unit_price' => 349.00, 'cost_price' => 200.00], 200),
            '*/products/*/reserve' => Http::response(['reserved' => true], 200),
            '*/products/*/release' => Http::response(['released' => true], 200),
            '*' => Http::response(['ok' => true], 200),
        ]);

        $partner = Partner::create([
            'name' => 'Stripe Strict Customer',
            'email' => 'stripe.strict@example.com',
            'country_code' => 'US',
            'segment' => 'men',
        ]);
        User::create([
            'name' => 'Stripe Strict Customer',
            'email' => 'stripe.strict@example.com',
            'password' => 'StrongCust#2026!',
            'role' => UserRole::Customer,
            'partner_id' => $partner->id,
            'is_active' => true,
        ]);
        $login = $this->postJson('/api/auth/login', [
            'email' => 'stripe.strict@example.com',
            'password' => 'StrongCust#2026!',
        ])->assertOk();
        $custHeaders = [
            'Authorization' => 'Bearer ' . $login->json('token'),
        ];

        // 1. Idempotent order creation with Idempotency-Key returns the same SaleOrder
        $orderKey = 'idem_order_bag_001';
        $orderRes1 = $this->postJson('/api/orders', [
            'partner_id' => $partner->id,
            'channel' => 'web',
            'lines' => [['sku' => 'SKU-1', 'quantity' => 1]],
        ], array_merge($custHeaders, ['Idempotency-Key' => $orderKey]))->assertCreated();

        $orderRes2 = $this->postJson('/api/orders', [
            'partner_id' => $partner->id,
            'channel' => 'web',
            'lines' => [['sku' => 'SKU-1', 'quantity' => 1]],
        ], array_merge($custHeaders, ['Idempotency-Key' => $orderKey]));
        $this->assertTrue(in_array($orderRes2->status(), [200, 201], true));
        $orderName = (string) $orderRes1->json('name');
        $this->assertSame($orderName, (string) $orderRes2->json('name'));
        $this->assertSame(1, SaleOrder::where('partner_id', $partner->id)->count());

        $order = SaleOrder::where('name', $orderName)->firstOrFail();

        // Create a second unrelated order for cross-order mismatch check
        $otherOrder = SaleOrder::create([
            'name' => 'SO99002',
            'partner_id' => $partner->id,
            'state' => OrderStatus::Draft,
            'payment_state' => 'unpaid',
            'amount_untaxed' => 349.00,
            'amount_total' => 349.00,
            'channel' => 'web',
        ]);

        // Mock Stripe SDK HTTP transport
        $mockStripeState = (object) [
            'intentStatus' => 'requires_payment_method',
            'amountReceived' => 0,
            'currency' => 'usd',
            'orderName' => $orderName,
            'createCalls' => 0,
        ];

        $fakeStripeClient = new class($mockStripeState) implements \Stripe\HttpClient\ClientInterface {
            public function __construct(private object $state) {}
            public function request($method, $absUrl, $headers, $params, $hasFile, $apiMode = 'v1', $maxNetworkRetries = null)
            {
                if (str_ends_with($absUrl, '/v1/payment_intents') && strtolower($method) === 'post') {
                    $this->state->createCalls++;
                    $body = json_encode([
                        'id' => 'pi_strict_test_' . $this->state->createCalls,
                        'object' => 'payment_intent',
                        'status' => 'requires_payment_method',
                        'client_secret' => 'pi_strict_test_' . $this->state->createCalls . '_secret_abc',
                        'amount' => 34900,
                        'amount_received' => 0,
                        'currency' => 'usd',
                        'metadata' => ['order_name' => $this->state->orderName],
                    ]);
                    return [$body, 200, []];
                }
                if (preg_match('#/v1/payment_intents/([^/?]+)#', $absUrl, $m) && strtolower($method) === 'get') {
                    $body = json_encode([
                        'id' => $m[1],
                        'object' => 'payment_intent',
                        'status' => $this->state->intentStatus,
                        'amount' => 34900,
                        'amount_received' => $this->state->amountReceived,
                        'currency' => $this->state->currency,
                        'metadata' => ['order_name' => $this->state->orderName],
                    ]);
                    return [$body, 200, []];
                }
                return ['{}', 200, []];
            }
        };

        \Stripe\ApiRequestor::setHttpClient($fakeStripeClient);
        try {
            // 2. Idempotent Stripe intent creation reuses the same PI
            $piRes1 = $this->postJson('/api/payments/stripe/intent', [
                'order_ref' => $orderName,
            ], array_merge($custHeaders, ['Idempotency-Key' => 'pay_idem_1']))->assertCreated();

            $piRes2 = $this->postJson('/api/payments/stripe/intent', [
                'order_ref' => $orderName,
            ], array_merge($custHeaders, ['Idempotency-Key' => 'pay_idem_1']))->assertOk();

            $piId = (string) $piRes1->json('payment_id');
            $this->assertSame($piId, (string) $piRes2->json('payment_id'));
            $this->assertSame(1, $mockStripeState->createCalls);

            // 3. Non-succeeded Stripe webhook must NEVER mark order as paid or confirmed
            $sendWebhook = function (string $eventId, string $eventType, array $obj) {
                $payload = json_encode([
                    'id' => $eventId,
                    'object' => 'event',
                    'type' => $eventType,
                    'data' => ['object' => $obj],
                ]);
                $ts = time();
                $sig = "t={$ts},v1=" . hash_hmac('sha256', "{$ts}.{$payload}", 'whsec_test_stripe_123');
                return $this->call('POST', '/api/webhooks/stripe', [], [], [], [
                    'CONTENT_TYPE' => 'application/json',
                    'HTTP_STRIPE_SIGNATURE' => $sig,
                ], $payload);
            };

            // Event type has 'payment_intent.processing' / status 'processing' -> never marks paid
            $sendWebhook('evt_processing_1', 'payment_intent.processing', [
                'id' => $piId,
                'object' => 'payment_intent',
                'status' => 'processing',
                'amount' => 34900,
                'amount_received' => 0,
                'currency' => 'usd',
                'metadata' => ['order_name' => $orderName],
            ])->assertOk();

            $order->refresh();
            $this->assertNotSame('paid', $order->payment_state);
            $this->assertSame(OrderStatus::Draft, $order->state);

            // Payment failed webhook marks failed, never paid
            $sendWebhook('evt_failed_1', 'payment_intent.payment_failed', [
                'id' => $piId,
                'object' => 'payment_intent',
                'status' => 'requires_payment_method',
                'amount' => 34900,
                'amount_received' => 0,
                'currency' => 'usd',
                'metadata' => ['order_name' => $orderName],
            ])->assertOk();

            $order->refresh();
            $this->assertSame('failed', $order->payment_state);
            $this->assertSame(OrderStatus::Draft, $order->state);

            // 4. Cross-order mismatch on verify-intent is rejected (422)
            $this->getJson('/api/payments/stripe/verify-intent?payment_intent_id=' . urlencode($piId) . '&order_ref=' . urlencode($otherOrder->name), $custHeaders)
                ->assertStatus(422)
                ->assertJsonPath('error', 'transaction_mismatch');

            // 5. verify-intent with requires_payment_method stays failed/unpaid
            $mockStripeState->intentStatus = 'requires_payment_method';
            $mockStripeState->amountReceived = 0;
            $this->getJson('/api/payments/stripe/verify-intent?payment_intent_id=' . urlencode($piId) . '&order_ref=' . urlencode($orderName), $custHeaders)
                ->assertOk()
                ->assertJsonPath('paid', false)
                ->assertJsonPath('status', 'failed');

            $order->refresh();
            $this->assertSame('failed', $order->payment_state);
            $this->assertSame(OrderStatus::Draft, $order->state);

            // 6. Retry issues a new PI since prior PI failed, and underpaid succeeded PI is rejected (422)
            $piRetryRes = $this->postJson('/api/payments/stripe/intent', [
                'order_ref' => $orderName,
            ], array_merge($custHeaders, ['Idempotency-Key' => 'pay_idem_2']))->assertCreated();
            $retryPiId = (string) $piRetryRes->json('payment_id');
            $this->assertNotSame($piId, $retryPiId);

            $mockStripeState->intentStatus = 'succeeded';
            $mockStripeState->amountReceived = 100; // $1.00 < $349.00
            $this->getJson('/api/payments/stripe/verify-intent?payment_intent_id=' . urlencode($retryPiId) . '&order_ref=' . urlencode($orderName), $custHeaders)
                ->assertStatus(422)
                ->assertJsonPath('error', 'verification_failed');

            $order->refresh();
            $this->assertSame(OrderStatus::Draft, $order->state);

            // 7. Full amount succeeded PI fulfills & confirms order once (and replay is idempotent)
            $mockStripeState->intentStatus = 'succeeded';
            $mockStripeState->amountReceived = 34900;
            $this->getJson('/api/payments/stripe/verify-intent?payment_intent_id=' . urlencode($retryPiId) . '&order_ref=' . urlencode($orderName), $custHeaders)
                ->assertOk()
                ->assertJsonPath('paid', true)
                ->assertJsonPath('payment_state', 'paid')
                ->assertJsonPath('order_state', 'sale');

            $this->getJson('/api/payments/stripe/verify-intent?payment_intent_id=' . urlencode($retryPiId) . '&order_ref=' . urlencode($orderName), $custHeaders)
                ->assertOk()
                ->assertJsonPath('paid', true)
                ->assertJsonPath('order_state', 'sale');

            // Replay webhook + fulfillTransaction directly must still send only ONE receipt email
            $sendWebhook('evt_succeeded_replay_1', 'payment_intent.succeeded', [
                'id' => $retryPiId,
                'object' => 'payment_intent',
                'status' => 'succeeded',
                'amount' => 34900,
                'amount_received' => 34900,
                'currency' => 'usd',
                'metadata' => ['order_name' => $orderName],
            ])->assertOk();

            Mail::assertSentTimes(StocklyPlainMail::class, 1);
            $this->assertSame(
                1,
                \App\Models\MailMessage::where('model', 'sale.order')
                    ->where('res_id', $order->id)
                    ->where('channel', 'email')
                    ->where('subject', "Payment Receipt: {$orderName}")
                    ->count()
            );
        } finally {
            \Stripe\ApiRequestor::setHttpClient(\Stripe\HttpClient\CurlClient::instance());
        }
    }
}
