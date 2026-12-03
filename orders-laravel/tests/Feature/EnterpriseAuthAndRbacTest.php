<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\AuthToken;
use App\Models\Partner;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class EnterpriseAuthAndRbacTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_requests_are_rejected_with_401(): void
    {
        $this->getJson('/api/orders')->assertStatus(401);
        $this->getJson('/api/audit-logs')->assertStatus(401);
        $this->getJson('/api/partners')->assertStatus(401);
    }

    public function test_token_logout_revocation_and_password_reset(): void
    {
        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Clara Sterling',
            'email' => 'clara@mayfair.co.uk',
            'password' => 'InitialPass123!',
            'country_code' => 'UK',
        ])->assertCreated();

        $token = $reg->json('token');

        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$token}"])
            ->assertOk()
            ->assertJsonPath('user.role', 'customer');

        // Logout revokes token immediately
        $this->postJson('/api/auth/logout', [], ['Authorization' => "Bearer {$token}"])->assertOk();
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$token}"])->assertStatus(401);

        // Forgot + reset password
        $forgot = $this->postJson('/api/auth/forgot-password', ['email' => 'clara@mayfair.co.uk'])->assertOk();
        $resetToken = $forgot->json('dev_reset_token');
        $this->assertNotEmpty($resetToken);

        $this->postJson('/api/auth/reset-password', [
            'email' => 'clara@mayfair.co.uk',
            'token' => $resetToken,
            'password' => 'NewSecurePass456!',
        ])->assertOk();

        // Old password fails, new password succeeds
        $this->postJson('/api/auth/login', ['email' => 'clara@mayfair.co.uk', 'password' => 'InitialPass123!'])->assertStatus(401);
        $this->postJson('/api/auth/login', ['email' => 'clara@mayfair.co.uk', 'password' => 'NewSecurePass456!'])->assertOk();
    }

    public function test_expired_token_is_rejected(): void
    {
        $user = User::create([
            'name' => 'Expired User',
            'email' => 'expired@stockly.io',
            'password' => 'Password123!',
            'role' => UserRole::Customer,
        ]);

        $plain = 'stk_expired_sample_token_12345678901234567890';
        AuthToken::create([
            'user_id' => $user->id,
            'name' => 'test',
            'token_hash' => hash('sha256', $plain),
            'expires_at' => now()->subMinute(),
        ]);

        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$plain}"])->assertStatus(401);
    }

    public function test_customer_bola_isolation_and_staff_rbac(): void
    {
        Queue::fake();
        Http::fake(['*' => Http::response(['reserved' => true, 'price' => 100, 'unit_price' => 100], 200)]);

        $regA = $this->postJson('/api/auth/register', [
            'name' => 'Customer A',
            'email' => 'cust-a@stockly.io',
            'password' => 'Password123!',
        ])->assertCreated();
        $tokenA = $regA->json('token');

        $regB = $this->postJson('/api/auth/register', [
            'name' => 'Customer B',
            'email' => 'cust-b@stockly.io',
            'password' => 'Password123!',
        ])->assertCreated();
        $tokenB = $regB->json('token');

        // Customer A creates order
        $orderA = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Authorization' => "Bearer {$tokenA}",
        ])->assertCreated();
        $refA = $orderA->json('name');

        // Customer B cannot see Customer A's order in list or inspect/cancel it directly
        $listB = $this->getJson('/api/orders', ['Authorization' => "Bearer {$tokenB}"])->assertOk();
        $this->assertCount(0, $listB->json('data'));

        $this->getJson("/api/orders/{$refA}", ['Authorization' => "Bearer {$tokenB}"])->assertStatus(403);
        $this->postJson("/api/orders/{$refA}/cancel", [], ['Authorization' => "Bearer {$tokenB}"])->assertStatus(403);

        // Customer cannot access staff-only endpoints
        $this->getJson('/api/audit-logs', ['Authorization' => "Bearer {$tokenA}"])->assertStatus(403);
        $this->getJson('/api/partners', ['Authorization' => "Bearer {$tokenA}"])->assertStatus(403);
        $this->postJson("/api/orders/{$refA}/lock", [], ['Authorization' => "Bearer {$tokenA}"])->assertStatus(403);
    }

    public function test_sign_in_with_telegram_widget_and_one_time_code(): void
    {
        config(['services.telegram.token' => '123456:TEST_BOT_TOKEN']);
        config(['services.telegram.admin_chat_ids' => ['777000']]);
        config(['services.internal_secret' => 'internal-test-secret']);

        // 1. Official Telegram Login Widget HMAC-SHA256 verification
        $authDate = time();
        $payload = [
            'id' => 777000,
            'first_name' => 'Long',
            'username' => 'long_admin',
            'auth_date' => $authDate,
        ];
        $fields = [
            "auth_date={$authDate}",
            'first_name=Long',
            'id=777000',
            'username=long_admin',
        ];
        sort($fields, SORT_STRING);
        $secretKey = hash('sha256', '123456:TEST_BOT_TOKEN', true);
        $payload['hash'] = hash_hmac('sha256', implode("\n", $fields), $secretKey);

        $widgetRes = $this->postJson('/api/auth/telegram', $payload)->assertOk();
        $widgetRes->assertJsonPath('user.role', 'admin');
        $this->assertNotEmpty($widgetRes->json('token'));

        // Tampered signature must fail with 401
        $payload['hash'] = str_repeat('0', 64);
        $this->postJson('/api/auth/telegram', $payload)->assertStatus(401);

        // 2. Telegram Bot 6-digit one-time `/login` code
        $issueRes = $this->postJson('/api/auth/telegram-code/issue', [
            'telegram_chat_id' => '555111',
            'telegram_username' => 'elena_tg',
            'telegram_name' => 'Elena TG',
        ], ['X-Internal-Secret' => 'internal-test-secret'])->assertCreated();

        $code = $issueRes->json('code');
        $this->assertSame(6, strlen($code));

        $verifyRes = $this->postJson('/api/auth/telegram-code/verify', ['code' => $code])->assertOk();
        $verifyRes->assertJsonPath('user.role', 'customer');
        $this->assertNotEmpty($verifyRes->json('token'));

        // Reusing same code must fail
        $this->postJson('/api/auth/telegram-code/verify', ['code' => $code])->assertStatus(401);
    }
}
