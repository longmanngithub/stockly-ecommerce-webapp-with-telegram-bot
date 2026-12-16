<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\AuthToken;
use App\Models\Partner;
use App\Models\PlatformSetting;
use App\Models\Role;
use App\Models\SaleOrder;
use App\Models\TelegramLoginCode;
use App\Models\TelegramLoginRequest;
use App\Models\User;
use App\Rules\StrongPassword;
use App\Services\AuditLogger;
use App\Services\IntegrationsClient;
use App\Services\RedisStore;
use App\Services\SmtpMailer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

final class AuthController extends Controller
{
    private const TOKEN_TTL_HOURS = 24;

    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => [
                'required',
                'string',
                'confirmed',
                new StrongPassword($request->input('email'), $request->input('name')),
            ],
            'country_code' => ['nullable', 'string', 'max:8'],
            'role' => ['prohibited'],
            'role_ids' => ['prohibited'],
            'custom_role_id' => ['prohibited'],
            'is_staff' => ['prohibited'],
            'permission_overrides' => ['prohibited'],
        ]);

        $email = strtolower(trim($data['email']));
        $hasPendingInvite = \App\Models\StaffInvitation::query()
            ->where('email', $email)
            ->whereNull('accepted_at')
            ->where('expires_at', '>', now())
            ->exists();

        if (str_ends_with($email, '@stockly.io') || $hasPendingInvite) {
            return response()->json([
                'error' => 'staff_invite_required',
                'message' => 'Employee accounts cannot sign up publicly. Ask a Super Admin or Operations Admin for an invitation link.',
            ], 422);
        }

        $partner = Partner::firstOrCreate(
            ['email' => $email],
            [
                'name' => $data['name'],
                'country_code' => strtoupper($data['country_code'] ?? 'US'),
            ]
        );

        $user = User::create([
            'name' => $data['name'],
            'email' => $email,
            'password' => $data['password'],
            'role' => UserRole::Customer,
            'partner_id' => $partner->id,
        ]);

        if ($customerRole = \App\Models\Role::where('slug', UserRole::Customer->value)->first()) {
            $user->roles()->syncWithoutDetaching([$customerRole->id]);
        }

        $issued = $this->issueToken($user, 'web-register', $request);
        AuditLogger::record('auth.register', 'user', (string) $user->id, ['email' => $user->email], $user, $request);

        $frontendBase = rtrim((string) config('app.frontend_url', 'http://localhost:3000'), '/');
        SmtpMailer::send(
            $user->email,
            'Welcome to Stockly',
            "Hello {$user->name},\n\nYour Stockly customer account is ready.\n\nBrowse the store, track deliveries, and manage your orders anytime:\n{$frontendBase}/",
            'res.users',
            $user->id,
        );

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::with('partner')->where('email', strtolower($data['email']))->first();
        if (!$user || !Hash::check($data['password'], $user->password)) {
            AuditLogger::record('auth.login_failed', 'user', null, ['email' => strtolower($data['email'])], null, $request);
            return response()->json(['error' => 'invalid_credentials', 'message' => 'Invalid email or password.'], 401);
        }
        if ($user->is_active === false) {
            return response()->json(['error' => 'account_disabled', 'message' => 'This account is suspended.'], 403);
        }
        $user->last_login_at = now();
        $user->save();

        $issued = $this->issueToken($user, 'web-login', $request);
        AuditLogger::record('auth.login', 'user', (string) $user->id, ['role' => $user->role->value], $user, $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        /** @var AuthToken|null $token */
        $token = $request->attributes->get('auth_token');
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');

        if ($token) {
            RedisStore::unlink("stockly:sess:{$token->token_hash}");
            $token->revoked_at = now();
            $token->save();
        }
        if ($user) {
            AuditLogger::record('auth.logout', 'user', (string) $user->id, [], $user, $request);
        }

        return response()->json(['logged_out' => true]);
    }

    public function refresh(Request $request): JsonResponse
    {
        /** @var AuthToken|null $old */
        $old = $request->attributes->get('auth_token');
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');

        if (!$user || !$old) {
            return response()->json(['error' => 'unauthenticated'], 401);
        }

        RedisStore::unlink("stockly:sess:{$old->token_hash}");
        $old->revoked_at = now();
        $old->save();

        $issued = $this->issueToken($user, 'web-refresh', $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if (!$user) {
            return response()->json(['error' => 'unauthenticated'], 401);
        }

        return response()->json(['user' => $this->serializeUser($user)]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);
        $email = strtolower(trim($data['email']));
        $user = User::where('email', $email)->first();

        if ($user && $user->is_active !== false) {
            $existing = DB::table('password_reset_tokens')->where('email', $email)->first();
            $onCooldown = $existing && Carbon::parse($existing->created_at)->addSeconds(60)->isFuture();

            if (!$onCooldown) {
                $resetToken = bin2hex(random_bytes(32));
                DB::table('password_reset_tokens')->updateOrInsert(
                    ['email' => $email],
                    ['token' => hash('sha256', $resetToken), 'created_at' => now()]
                );

                $frontendBase = rtrim((string) config('app.frontend_url', 'http://localhost:3000'), '/');
                $resetUrl = $frontendBase . '/forgot-password?token=' . urlencode($resetToken);

                SmtpMailer::send(
                    $email,
                    'Reset Your Stockly Password',
                    "Hello {$user->name},\n\nWe received a request to reset your Stockly password.\n\nOpen the secure link below to choose a new password (expires in 30 minutes):\n{$resetUrl}\n\nIf you did not request this change, you can safely ignore this email.",
                    'res.users',
                    $user->id,
                );

                AuditLogger::record('auth.password_reset_requested', 'user', (string) $user->id, [], $user, $request);
            }
        }

        return response()->json([
            'message' => 'If an account matches that email address, password reset instructions have been sent.',
        ]);
    }

    public function verifyResetToken(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'min:32'],
        ]);

        $resolved = $this->resolveValidResetToken($data['token']);
        if (!$resolved) {
            return response()->json([
                'valid' => false,
                'error' => 'invalid_reset_token',
                'message' => 'This password reset link is invalid or has expired. Please request a new one.',
            ], 422);
        }

        return response()->json([
            'valid' => true,
            'email_hint' => $this->maskEmail($resolved['user']->email),
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $meta = $request->validate([
            'token' => ['required', 'string', 'min:32'],
            'email' => ['nullable', 'email'],
        ]);

        $resolved = $this->resolveValidResetToken($meta['token']);
        if (!$resolved) {
            return response()->json([
                'error' => 'invalid_reset_token',
                'message' => 'Reset link is invalid or has expired. Please request a new one.',
            ], 422);
        }

        /** @var User $user */
        $user = $resolved['user'];
        $email = strtolower($user->email);

        if (!empty($meta['email']) && !hash_equals($email, strtolower(trim($meta['email'])))) {
            return response()->json([
                'error' => 'invalid_reset_token',
                'message' => 'Reset link is invalid or has expired. Please request a new one.',
            ], 422);
        }

        $data = $request->validate([
            'password' => [
                'required',
                'string',
                'confirmed',
                new StrongPassword($user->email, $user->name),
            ],
        ]);

        if (Hash::check($data['password'], $user->password)) {
            return response()->json([
                'error' => 'password_reused',
                'message' => 'Your new password must be different from your current password.',
            ], 422);
        }

        $user->password = $data['password'];
        $user->save();

        // Revoke all active sessions & invalidate their Redis caches + the single-use reset token
        $activeHashes = AuthToken::where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->pluck('token_hash')
            ->map(fn (string $h) => "stockly:sess:{$h}")
            ->all();
        RedisStore::unlink($activeHashes);
        AuthToken::where('user_id', $user->id)->whereNull('revoked_at')->update(['revoked_at' => now()]);
        DB::table('password_reset_tokens')->where('email', $email)->delete();

        SmtpMailer::send(
            $email,
            'Your Stockly Password Was Changed',
            "Hello {$user->name},\n\nYour Stockly account password was successfully reset and all previous active sessions were signed out.\n\nIf you did not perform this action, contact your administrator immediately.",
            'res.users',
            $user->id,
        );

        AuditLogger::record('auth.password_reset_completed', 'user', (string) $user->id, [], $user, $request);

        return response()->json(['reset' => true]);
    }

    /**
     * Resolve an unexpired, active-user password reset token by its SHA-256 digest.
     *
     * @return array{record: object, user: User}|null
     */
    private function resolveValidResetToken(string $plainToken): ?array
    {
        $record = DB::table('password_reset_tokens')
            ->where('token', hash('sha256', trim($plainToken)))
            ->first();

        if (!$record || Carbon::parse($record->created_at)->addMinutes(30)->isPast()) {
            return null;
        }

        $user = User::where('email', strtolower((string) $record->email))->first();
        if (!$user || $user->is_active === false) {
            return null;
        }

        return ['record' => $record, 'user' => $user];
    }

    private function maskEmail(string $email): string
    {
        $parts = explode('@', $email, 2);
        if (count($parts) !== 2) {
            return '***';
        }
        [$local, $domain] = $parts;
        $visible = mb_substr($local, 0, min(2, mb_strlen($local)));
        return $visible . str_repeat('*', max(3, mb_strlen($local) - mb_strlen($visible))) . '@' . $domain;
    }

    /**
     * Official Telegram Login Widget verification (HMAC-SHA256).
     */
    public function telegramWidgetLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'id' => ['required'],
            'first_name' => ['required', 'string', 'max:120'],
            'last_name' => ['nullable', 'string', 'max:120'],
            'username' => ['nullable', 'string', 'max:64'],
            'photo_url' => ['nullable', 'string', 'max:512'],
            'auth_date' => ['required', 'integer'],
            'hash' => ['required', 'string', 'size:64'],
        ]);

        $botToken = IntegrationsClient::secret('telegram', 'bot_token', (string) config('services.telegram.token', ''));
        if ($botToken === '') {
            return response()->json([
                'error' => 'telegram_not_configured',
                'message' => 'Telegram Bot Token is not configured on the server. Use Telegram Bot /login code instead.',
            ], 503);
        }

        if (abs(time() - (int) $data['auth_date']) > 300) {
            return response()->json(['error' => 'telegram_auth_expired', 'message' => 'Telegram auth payload expired.'], 401);
        }

        $checkFields = [];
        foreach (['auth_date', 'first_name', 'id', 'last_name', 'photo_url', 'username'] as $field) {
            if (isset($data[$field]) && $data[$field] !== '' && $data[$field] !== null) {
                $checkFields[] = "{$field}={$data[$field]}";
            }
        }
        sort($checkFields, SORT_STRING);
        $dataCheckString = implode("\n", $checkFields);

        $secretKey = hash('sha256', $botToken, true);
        $expectedHash = hash_hmac('sha256', $dataCheckString, $secretKey);

        if (!hash_equals($expectedHash, strtolower($data['hash']))) {
            return response()->json(['error' => 'invalid_telegram_signature', 'message' => 'Telegram signature mismatch.'], 401);
        }

        $fullName = trim($data['first_name'] . ' ' . ($data['last_name'] ?? ''));
        $user = $this->findOrCreateTelegramUser((string) $data['id'], $data['username'] ?? null, $fullName);
        $issued = $this->issueToken($user, 'telegram-widget', $request);

        AuditLogger::record('auth.telegram_widget_login', 'user', (string) $user->id, [
            'telegram_chat_id' => (string) $data['id'],
        ], $user, $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    /**
     * Official Telegram Mini App (WebApp) initData verification (HMAC-SHA256 with "WebAppData").
     */
    public function telegramWebAppLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'init_data' => ['required', 'string', 'min:10'],
        ]);

        $botToken = IntegrationsClient::secret('telegram', 'bot_token', (string) config('services.telegram.token', ''));
        if ($botToken === '') {
            return response()->json([
                'error' => 'telegram_not_configured',
                'message' => 'Telegram Bot Token is not configured on the server.',
            ], 503);
        }

        parse_str($data['init_data'], $params);
        $hash = (string) ($params['hash'] ?? '');
        if (!preg_match('/^[a-f0-9]{64}$/i', $hash)) {
            return response()->json([
                'error' => 'invalid_telegram_signature',
                'message' => 'Invalid Telegram Mini App payload.',
            ], 401);
        }

        unset($params['hash']);
        $authDate = (int) ($params['auth_date'] ?? 0);
        if ($authDate <= 0 || abs(time() - $authDate) > 86400) {
            return response()->json([
                'error' => 'telegram_auth_expired',
                'message' => 'Telegram Mini App session expired. Please reopen from Telegram.',
            ], 401);
        }

        ksort($params, SORT_STRING);
        $checkFields = [];
        foreach ($params as $key => $val) {
            if (is_scalar($val)) {
                $checkFields[] = "{$key}={$val}";
            }
        }
        $dataCheckString = implode("\n", $checkFields);

        $secretKey = hash_hmac('sha256', $botToken, 'WebAppData', true);
        $expectedHash = hash_hmac('sha256', $dataCheckString, $secretKey);

        if (!hash_equals($expectedHash, strtolower($hash))) {
            return response()->json([
                'error' => 'invalid_telegram_signature',
                'message' => 'Telegram Mini App signature mismatch.',
            ], 401);
        }

        $tgUser = json_decode((string) ($params['user'] ?? ''), true);
        if (!is_array($tgUser) || empty($tgUser['id'])) {
            return response()->json([
                'error' => 'invalid_telegram_user',
                'message' => 'Missing Telegram user profile in Mini App payload.',
            ], 422);
        }

        $firstName = trim((string) ($tgUser['first_name'] ?? ''));
        $lastName = trim((string) ($tgUser['last_name'] ?? ''));
        $fullName = trim($firstName . ' ' . $lastName) ?: (string) ($tgUser['username'] ?? 'Telegram User');

        $user = $this->findOrCreateTelegramUser(
            (string) $tgUser['id'],
            isset($tgUser['username']) ? (string) $tgUser['username'] : null,
            $fullName
        );
        $issued = $this->issueToken($user, 'telegram-webapp', $request);

        AuditLogger::record('auth.telegram_webapp_login', 'user', (string) $user->id, [
            'telegram_chat_id' => (string) $tgUser['id'],
        ], $user, $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    /**
     * Internal Telegram chat identity lookup for role-adaptive bot UX.
     * Strictly resolves role & permissions from persisted database records (zero auto-admin).
     */
    public function telegramIdentity(Request $request): JsonResponse
    {
        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));
        if ($configuredSecret !== '' && !hash_equals($configuredSecret, $providedSecret)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }

        $data = $request->validate([
            'chat_id' => ['required', 'string', 'max:64'],
        ]);

        $chatId = trim($data['chat_id']);
        $partner = Partner::where('telegram_chat_id', $chatId)->first();
        $user = $partner ? User::with(['roles', 'permissionOverrides'])->where('partner_id', $partner->id)->first() : null;

        // If a staff/user account shares the linked partner email without partner_id set, auto-bind them.
        if ($partner && !$user && $partner->email && !str_ends_with(strtolower($partner->email), '@telegram.stockly.local')) {
            $user = User::with(['roles', 'permissionOverrides'])
                ->whereRaw('LOWER(email) = ?', [strtolower($partner->email)])
                ->first();
            if ($user) {
                $user->partner_id = $partner->id;
                $user->save();
                $user->invalidateRbacCache();
            }
        }

        $ordersCount = $partner ? SaleOrder::where('partner_id', $partner->id)->count() : 0;

        $isStaff = $user ? $user->isStaff() : false;
        $resolvedRole = $user ? $user->highestPriorityRoleSlug() : UserRole::Customer->value;
        $permissions = $user ? $user->effectivePermissions() : ['catalog.read'];
        $roles = $user ? $user->roles->pluck('slug')->values()->all() : ['customer'];
        if ($user && !in_array($user->role->value, $roles, true)) {
            $roles[] = $user->role->value;
        }
        $roleNames = $user
            ? $user->roles->pluck('name')->values()->all()
            : ['Storefront Customer'];
        if ($user && empty($roleNames)) {
            $roleNames = [$resolvedRole];
        }

        return response()->json([
            'linked' => $partner !== null,
            'is_staff' => $isStaff,
            'role' => $resolvedRole,
            'roles' => array_values(array_unique($roles)),
            'role_names' => array_values(array_unique($roleNames)),
            'permissions' => $permissions,
            'name' => $user?->name ?? $partner?->name,
            'email' => $user?->email ?? $partner?->email,
            'orders_count' => $ordersCount,
        ]);
    }

    /**
     * Creates a short-lived approval request for unified "Sign in with Telegram" redirect + bot prompt.
     */
    public function createTelegramLoginRequest(): JsonResponse
    {
        $token = bin2hex(random_bytes(24));
        $expiresAt = now()->addMinutes(5);

        TelegramLoginRequest::create([
            'token' => $token,
            'status' => 'pending',
            'expires_at' => $expiresAt,
        ]);

        $botUsername = ltrim(IntegrationsClient::publicVal('telegram', 'bot_username', (string) config('services.telegram.bot_username', '')), '@');
        if ($botUsername === '') {
            try {
                $botUsername = ltrim((string) (PlatformSetting::first()?->telegram_bot_username ?? ''), '@');
            } catch (\Throwable) {
                $botUsername = '';
            }
        }

        $deepLink = $botUsername !== '' ? "https://t.me/{$botUsername}?start=login_{$token}" : null;

        return response()->json([
            'token' => $token,
            'status' => 'pending',
            'bot_username' => $botUsername ?: null,
            'deep_link' => $deepLink,
            'expires_at' => $expiresAt->toIso8601String(),
        ], 201);
    }

    /**
     * Polls whether the user tapped Approve / Deny inside the Telegram Bot.
     */
    public function pollTelegramLoginRequest(string $token): JsonResponse
    {
        $reqRow = TelegramLoginRequest::where('token', trim($token))->first();
        if (!$reqRow) {
            return response()->json(['status' => 'expired'], 404);
        }

        if ($reqRow->isExpired() && $reqRow->status === 'pending') {
            $reqRow->status = 'expired';
            $reqRow->save();
        }

        return response()->json([
            'status' => $reqRow->status,
            'expires_at' => $reqRow->expires_at->toIso8601String(),
        ]);
    }

    /**
     * Internal decision callback invoked by Telegram Bot after user taps Approve or Deny.
     */
    public function decideTelegramLoginRequest(string $token, Request $request): JsonResponse
    {
        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));
        if ($configuredSecret !== '' && !hash_equals($configuredSecret, $providedSecret)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }

        $data = $request->validate([
            'decision' => ['required', 'string', 'in:approve,deny'],
            'telegram_chat_id' => ['required', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
            'telegram_name' => ['nullable', 'string', 'max:120'],
        ]);

        $reqRow = TelegramLoginRequest::where('token', trim($token))->first();
        if (!$reqRow || $reqRow->isExpired() || $reqRow->status !== 'pending') {
            return response()->json([
                'error' => 'login_request_expired',
                'message' => 'This sign-in request has expired or was already handled.',
            ], 422);
        }

        $reqRow->telegram_chat_id = $data['telegram_chat_id'];
        $reqRow->telegram_username = $data['telegram_username'] ?? null;
        $reqRow->telegram_name = $data['telegram_name'] ?? null;

        if ($data['decision'] === 'deny') {
            $reqRow->status = 'denied';
            $reqRow->save();
            return response()->json(['status' => 'denied']);
        }

        $user = $this->findOrCreateTelegramUser(
            $data['telegram_chat_id'],
            $data['telegram_username'] ?? null,
            $data['telegram_name'] ?: ($data['telegram_username'] ?? 'Telegram User')
        );

        $reqRow->status = 'approved';
        $reqRow->user_id = $user->id;
        $reqRow->approved_at = now();
        $reqRow->save();

        return response()->json([
            'status' => 'approved',
            'user_name' => $user->name,
            'role' => $user->role->value,
        ]);
    }

    /**
     * Exchanges an approved Telegram login challenge for a single-use session token.
     */
    public function exchangeTelegramLoginRequest(string $token, Request $request): JsonResponse
    {
        $reqRow = TelegramLoginRequest::where('token', trim($token))->first();
        if (!$reqRow || $reqRow->isExpired() || $reqRow->status !== 'approved' || !$reqRow->user_id) {
            return response()->json([
                'error' => 'login_not_approved',
                'message' => 'Telegram sign-in has not been approved yet or has expired.',
            ], 401);
        }

        $user = User::with(['partner', 'roles'])->findOrFail($reqRow->user_id);
        if (!($user->is_active ?? true)) {
            return response()->json(['error' => 'account_disabled', 'message' => 'This account is disabled.'], 403);
        }

        $reqRow->status = 'consumed';
        $reqRow->save();

        $user->last_login_at = now();
        $user->save();

        $issued = $this->issueToken($user, 'telegram-approval', $request);
        AuditLogger::record('auth.telegram_approval_login', 'user', (string) $user->id, [
            'telegram_chat_id' => $reqRow->telegram_chat_id,
        ], $user, $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    /**
     * Issued internally by Telegram Bot `/login` command (requires X-Internal-Secret).
     */
    public function issueTelegramCode(Request $request): JsonResponse
    {
        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));
        if ($configuredSecret !== '' && !hash_equals($configuredSecret, $providedSecret)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }

        $data = $request->validate([
            'telegram_chat_id' => ['required', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
            'telegram_name' => ['nullable', 'string', 'max:120'],
        ]);

        $plainCode = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $expiresAt = now()->addMinutes(5);

        TelegramLoginCode::create([
            'code_hash' => hash('sha256', $plainCode),
            'telegram_chat_id' => $data['telegram_chat_id'],
            'telegram_username' => $data['telegram_username'] ?? null,
            'telegram_name' => $data['telegram_name'] ?? null,
            'expires_at' => $expiresAt,
        ]);

        return response()->json([
            'code' => $plainCode,
            'expires_at' => $expiresAt->toIso8601String(),
        ], 201);
    }

    /**
     * Public endpoint verifying the 6-digit Telegram `/login` code and returning a session token.
     */
    public function verifyTelegramCode(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'size:6'],
        ]);

        $record = TelegramLoginCode::where('code_hash', hash('sha256', trim($data['code'])))->first();
        if (!$record || !$record->isValid()) {
            return response()->json(['error' => 'invalid_code', 'message' => 'Login code is invalid or expired.'], 401);
        }

        $record->used_at = now();
        $record->save();

        $user = $this->findOrCreateTelegramUser(
            $record->telegram_chat_id,
            $record->telegram_username,
            $record->telegram_name ?: 'Telegram User'
        );
        $issued = $this->issueToken($user, 'telegram-code', $request);

        AuditLogger::record('auth.telegram_code_login', 'user', (string) $user->id, [
            'telegram_chat_id' => $record->telegram_chat_id,
        ], $user, $request);

        return response()->json([
            'user' => $this->serializeUser($user),
            'token' => $issued['plain'],
            'expires_at' => $issued['expires_at']->toIso8601String(),
        ]);
    }

    private function findOrCreateTelegramUser(string $chatId, ?string $username, string $displayName): User
    {
        $partner = Partner::where('telegram_chat_id', $chatId)->first();
        if (!$partner) {
            $partner = Partner::create([
                'name' => $displayName,
                'email' => "tg_{$chatId}@telegram.stockly.local",
                'country_code' => 'US',
                'telegram_chat_id' => $chatId,
                'telegram_username' => $username,
            ]);
        } elseif ($username && !$partner->telegram_username) {
            $partner->telegram_username = $username;
            $partner->save();
        }

        // Security rule: never auto-promote new Telegram sign-ins to staff/admin.
        // Staff roles are granted exclusively via Super Admin / Admin invitation or manual RBAC assignment.
        $user = User::with(['roles', 'permissionOverrides', 'partner'])
            ->where('partner_id', $partner->id)
            ->first();
        if (!$user && $partner->email && !str_ends_with(strtolower($partner->email), '@telegram.stockly.local')) {
            $user = User::with(['roles', 'permissionOverrides', 'partner'])
                ->whereRaw('LOWER(email) = ?', [strtolower($partner->email)])
                ->first();
            if ($user) {
                $user->partner_id = $partner->id;
                $user->save();
            }
        }
        if (!$user) {
            $email = $partner->email ?: "tg_{$chatId}@telegram.stockly.local";
            $user = User::firstOrCreate(
                ['email' => strtolower($email)],
                [
                    'name' => $partner->name,
                    'password' => Str::random(32) . '!Aa1',
                    'role' => UserRole::Customer,
                    'partner_id' => $partner->id,
                ]
            );
            if ($custRole = Role::where('slug', UserRole::Customer->value)->first()) {
                $user->roles()->syncWithoutDetaching([$custRole->id]);
            }
        }

        return $user->load(['partner', 'roles', 'permissionOverrides']);
    }

    private function deriveSessionLabel(string $channel, ?Request $request): string
    {
        if (!$request || $channel === 'telegram-webapp') {
            return $channel;
        }
        $ua = strtolower((string) $request->userAgent());
        $browser = str_contains($ua, 'edg') ? 'Edge'
            : (str_contains($ua, 'chrome') ? 'Chrome'
            : (str_contains($ua, 'safari') ? 'Safari'
            : (str_contains($ua, 'firefox') ? 'Firefox' : 'Browser')));
        $os = (str_contains($ua, 'iphone') || str_contains($ua, 'ipad')) ? 'iOS'
            : (str_contains($ua, 'android') ? 'Android'
            : (str_contains($ua, 'mac') ? 'macOS'
            : (str_contains($ua, 'windows') ? 'Windows' : 'Desktop')));
        if ($ua === '' || str_contains($ua, 'symfony')) {
            return $channel;
        }
        return "{$channel} · {$browser}/{$os}";
    }

    private function issueToken(User $user, string $name, ?Request $request = null): array
    {
        $sessionLabel = $this->deriveSessionLabel($name, $request);
        $plain = 'stk_' . Str::random(56);
        $expiresAt = now()->addHours(self::TOKEN_TTL_HOURS);

        // Prevent repetitive duplicate sessions from the same user + device/channel
        $duplicates = AuthToken::where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->where(function ($q) use ($sessionLabel, $name) {
                $q->where('name', $sessionLabel);
                if ($sessionLabel !== $name) {
                    $q->orWhere('name', $name);
                }
            })
            ->get();

        if ($duplicates->isNotEmpty()) {
            $cacheKeys = $duplicates->pluck('token_hash')->map(fn (string $h) => "stockly:sess:{$h}")->all();
            RedisStore::unlink($cacheKeys);
            AuthToken::whereIn('id', $duplicates->pluck('id')->all())->update(['revoked_at' => now()]);
        }

        // Prune stale expired/revoked tokens older than 7 days to keep table & session list clean
        AuthToken::where('user_id', $user->id)
            ->where(function ($q) {
                $q->where('expires_at', '<', now()->subDays(7))
                    ->orWhere(function ($rq) {
                        $rq->whereNotNull('revoked_at')->where('revoked_at', '<', now()->subDays(7));
                    });
            })
            ->delete();

        AuthToken::create([
            'user_id' => $user->id,
            'name' => $sessionLabel,
            'token_hash' => hash('sha256', $plain),
            'expires_at' => $expiresAt,
        ]);

        return ['plain' => $plain, 'expires_at' => $expiresAt];
    }

    private function serializeUser(User $user): array
    {
        $user->loadMissing(['roles', 'partner', 'permissionOverrides']);
        $settings = null;
        try {
            $settings = PlatformSetting::current();
        } catch (\Throwable) {
            $settings = null;
        }

        $rolesList = $user->roles->map(fn (Role $r) => [
            'id' => $r->id,
            'slug' => $r->slug,
            'name' => $r->name,
            'color' => $r->color ?: '#2563EB',
            'is_system' => $r->is_system,
        ])->values()->all();

        $primarySlug = $user->highestPriorityRoleSlug();
        $hasPrimaryInList = collect($rolesList)->contains(fn (array $r) => $r['slug'] === $user->role->value);
        if (!$hasPrimaryInList) {
            if ($primaryRoleModel = Role::where('slug', $user->role->value)->first()) {
                array_unshift($rolesList, [
                    'id' => $primaryRoleModel->id,
                    'slug' => $primaryRoleModel->slug,
                    'name' => $primaryRoleModel->name,
                    'color' => $primaryRoleModel->color ?: '#2563EB',
                    'is_system' => $primaryRoleModel->is_system,
                ]);
            }
        }

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $primarySlug,
            'is_staff' => $user->isStaff(),
            'roles' => $rolesList,
            'custom_role_id' => $user->custom_role_id,
            'permissions' => $user->effectivePermissions(),
            'partner_id' => $user->partner_id,
            'avatar_url' => $user->avatar_url,
            'telegram_linked' => (bool) ($user->partner?->telegram_chat_id),
            'telegram_username' => $user->partner?->telegram_username,
            'is_active' => $user->is_active ?? true,
            'onboarding_completed' => (bool) ($settings?->onboarding_completed_at),
            'partner' => $user->partner,
        ];
    }
}
