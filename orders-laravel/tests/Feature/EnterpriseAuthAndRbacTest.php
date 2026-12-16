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
        // Reject weak password on registration
        $this->postJson('/api/auth/register', [
            'name' => 'Clara Sterling',
            'email' => 'clara@mayfair.co.uk',
            'password' => 'weak1234',
            'password_confirmation' => 'weak1234',
            'country_code' => 'UK',
        ])->assertStatus(422);

        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Clara Sterling',
            'email' => 'clara@mayfair.co.uk',
            'password' => 'StocklyVault#2026!',
            'password_confirmation' => 'StocklyVault#2026!',
            'country_code' => 'UK',
        ])->assertCreated();

        $token = $reg->json('token');

        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$token}"])
            ->assertOk()
            ->assertJsonPath('user.role', 'customer');

        // Logout revokes token immediately
        $this->postJson('/api/auth/logout', [], ['Authorization' => "Bearer {$token}"])->assertOk();
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$token}"])->assertStatus(401);

        // Forgot + reset password (must never leak dev_reset_token in HTTP response)
        $forgot = $this->postJson('/api/auth/forgot-password', ['email' => 'clara@mayfair.co.uk'])->assertOk();
        $this->assertNull($forgot->json('dev_reset_token'));

        $resetMail = \App\Models\MailMessage::query()
            ->where('recipient', 'clara@mayfair.co.uk')
            ->latest('id')
            ->first();
        $this->assertNotNull($resetMail);
        $this->assertStringContainsString('/forgot-password?token=', $resetMail->body);
        $this->assertStringNotContainsString('&email=', $resetMail->body);
        preg_match('/token=([a-f0-9]{64})/', $resetMail->body, $matches);
        $resetToken = $matches[1] ?? '';
        $this->assertNotEmpty($resetToken);

        // Token verification endpoint identifies masked account cleanly & rejects bad tokens
        $this->getJson('/api/auth/reset-password/verify?token=' . str_repeat('b', 64))
            ->assertStatus(422)
            ->assertJsonPath('valid', false);

        $this->getJson('/api/auth/reset-password/verify?token=' . $resetToken)
            ->assertOk()
            ->assertJsonPath('valid', true)
            ->assertJsonPath('email_hint', 'cl***@mayfair.co.uk');

        // Reject reusing the exact same password (no email param needed — identified by token)
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'StocklyVault#2026!',
            'password_confirmation' => 'StocklyVault#2026!',
        ])->assertStatus(422);

        // Reject personal email/name token resolved from user record
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'ClaraVault#2026!',
            'password_confirmation' => 'ClaraVault#2026!',
        ])->assertStatus(422);

        // Reject weak replacement password
        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'weak1234',
            'password_confirmation' => 'weak1234',
        ])->assertStatus(422);

        $this->postJson('/api/auth/reset-password', [
            'token' => $resetToken,
            'password' => 'NewSecureVault#2026!',
            'password_confirmation' => 'NewSecureVault#2026!',
        ])->assertOk();

        // Verify login works with the rotated strong password and old weak check does not
        $this->postJson('/api/auth/login', [
            'email' => 'clara@mayfair.co.uk',
            'password' => 'StocklyVault#2026!',
        ])->assertStatus(401);

        // Reusing a single-use reset token must fail
        $this->postJson('/api/auth/reset-password', [
            'email' => 'clara@mayfair.co.uk',
            'token' => $resetToken,
            'password' => 'AnotherStrongVault#2026!',
            'password_confirmation' => 'AnotherStrongVault#2026!',
        ])->assertStatus(422);

        $loginRes = $this->postJson('/api/auth/login', [
            'email' => 'clara@mayfair.co.uk',
            'password' => 'NewSecureVault#2026!',
        ])->assertOk();

        // Check that invalid/tampered reset token fails even for valid user
        $this->postJson('/api/auth/reset-password', [
            'email' => 'clara@mayfair.co.uk',
            'token' => str_repeat('a', 64),
            'password' => 'YetAnotherVault#2026!',
            'password_confirmation' => 'YetAnotherVault#2026!',
        ])->assertStatus(422);

        // Self-service password change also revokes other active sessions
        $tok2 = $this->postJson('/api/auth/login', [
            'email' => 'clara@mayfair.co.uk',
            'password' => 'NewSecureVault#2026!',
        ])->assertOk()->json('token');

        $this->postJson('/api/account/password', [
            'current_password' => 'NewSecureVault#2026!',
            'new_password' => 'FinalRotatedVault#2026!',
            'new_password_confirmation' => 'FinalRotatedVault#2026!',
        ], ['Authorization' => "Bearer {$tok2}"])->assertOk();

        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$loginRes->json('token')}"])->assertStatus(401);
        $this->getJson('/api/auth/me', ['Authorization' => "Bearer {$tok2}"])->assertOk();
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
            'email' => 'cust-a@example.com',
            'password' => 'CustSecureVault#2026!',
            'password_confirmation' => 'CustSecureVault#2026!',
        ])->assertCreated();
        $tokenA = $regA->json('token');

        $regB = $this->postJson('/api/auth/register', [
            'name' => 'Customer B',
            'email' => 'cust-b@example.com',
            'password' => 'CustBVaultSecure#2026!',
            'password_confirmation' => 'CustBVaultSecure#2026!',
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
        $widgetRes->assertJsonPath('user.role', 'customer');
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

    public function test_telegram_webapp_auto_auth_and_identity_lookup(): void
    {
        config(['services.telegram.token' => '123456:TEST_BOT_TOKEN']);
        config(['services.telegram.admin_chat_ids' => ['777000']]);
        config(['services.internal_secret' => 'internal-test-secret']);

        // Create an existing super_admin linked to chat_id 888999 to verify role preservation
        $partner = Partner::create([
            'name' => 'Root Operator',
            'email' => 'root-ops@stockly.io',
            'country_code' => 'US',
            'telegram_chat_id' => '888999',
        ]);
        User::create([
            'name' => 'Root Operator',
            'email' => 'root-ops@stockly.io',
            'password' => 'SuperOperatorVault#2026!',
            'role' => UserRole::SuperAdmin,
            'partner_id' => $partner->id,
        ]);

        // Helper closure to sign Telegram Mini App initData with "WebAppData"
        $signInitData = function (array $tgUser, int $authDate): string {
            $params = [
                'auth_date' => (string) $authDate,
                'query_id' => 'AAHdF6IQAAAAAN0XohDhrOrc',
                'user' => json_encode($tgUser, JSON_UNESCAPED_SLASHES),
            ];
            ksort($params, SORT_STRING);
            $pairs = [];
            foreach ($params as $k => $v) {
                $pairs[] = "{$k}={$v}";
            }
            $secretKey = hash_hmac('sha256', '123456:TEST_BOT_TOKEN', 'WebAppData', true);
            $params['hash'] = hash_hmac('sha256', implode("\n", $pairs), $secretKey);
            return http_build_query($params);
        };

        // 1. Linked super_admin authenticating via Mini App must keep super_admin (never downgraded)
        $validSuperAdminInit = $signInitData(['id' => 888999, 'first_name' => 'Root', 'username' => 'root_ops'], time());
        $saRes = $this->postJson('/api/auth/telegram-webapp', ['init_data' => $validSuperAdminInit])->assertOk();
        $saRes->assertJsonPath('user.role', 'super_admin');
        $this->assertNotEmpty($saRes->json('token'));

        // 2. Customer authenticating via Mini App auto-provisions customer session
        $validCustInit = $signInitData(['id' => 444222, 'first_name' => 'Alice', 'last_name' => 'Customer'], time());
        $custRes = $this->postJson('/api/auth/telegram-webapp', ['init_data' => $validCustInit])->assertOk();
        $custRes->assertJsonPath('user.role', 'customer');

        // 3. Tampered signature & expired auth_date rejected with 401
        $this->postJson('/api/auth/telegram-webapp', ['init_data' => $validCustInit . 'tamper'])->assertStatus(401);
        $expiredInit = $signInitData(['id' => 444222, 'first_name' => 'Alice'], time() - 90000);
        $this->postJson('/api/auth/telegram-webapp', ['init_data' => $expiredInit])->assertStatus(401);

        // 4. Internal identity lookup endpoint reflects role-adaptive staff/customer state
        $this->getJson('/api/auth/telegram-identity?chat_id=888999')
            ->assertStatus(401);

        $this->getJson('/api/auth/telegram-identity?chat_id=888999', ['X-Internal-Secret' => 'internal-test-secret'])
            ->assertOk()
            ->assertJsonPath('linked', true)
            ->assertJsonPath('is_staff', true)
            ->assertJsonPath('role', 'super_admin');

        $this->getJson('/api/auth/telegram-identity?chat_id=444222', ['X-Internal-Secret' => 'internal-test-secret'])
            ->assertOk()
            ->assertJsonPath('linked', true)
            ->assertJsonPath('is_staff', false)
            ->assertJsonPath('role', 'customer');
    }
}
