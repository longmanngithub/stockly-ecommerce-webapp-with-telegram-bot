<?php

namespace App\Http\Controllers;

use App\Models\AuthToken;
use App\Models\PlatformSetting;
use App\Models\User;
use App\Rules\StrongPassword;
use App\Services\AuditLogger;
use App\Services\RedisStore;
use App\Services\SmtpMailer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;

final class SettingsController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json(['settings' => PlatformSetting::current()]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'company_name' => ['nullable', 'string', 'max:120'],
            'company_logo_url' => ['nullable', 'string', 'max:512'],
            'currency' => ['nullable', 'string', 'max:8'],
            'default_tax_rate' => ['nullable', 'numeric', 'min:0', 'max:50'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'timezone' => ['nullable', 'string', 'max:64'],
            'default_warehouse_code' => ['nullable', 'string', 'max:16'],
            'auto_replenish_enabled' => ['nullable', 'boolean'],
            's3_enabled' => ['nullable', 'boolean'],
            'telegram_bot_username' => ['nullable', 'string', 'max:80'],
            'crm_use_leads' => ['nullable', 'boolean'],
            'crm_use_recurring_revenues' => ['nullable', 'boolean'],
            'crm_predictive_scoring' => ['nullable', 'boolean'],
            'crm_auto_assign' => ['nullable', 'boolean'],
            'smtp_enabled' => ['nullable', 'boolean'],
            'smtp_host' => ['nullable', 'string', 'max:120'],
            'smtp_port' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'smtp_encryption' => ['nullable', 'string', 'in:tls,ssl'],
            'smtp_username' => ['nullable', 'string', 'max:160'],
            'smtp_password' => ['nullable', 'string', 'max:256'],
            'smtp_from_address' => ['nullable', 'email', 'max:160'],
            'smtp_from_name' => ['nullable', 'string', 'max:120'],
        ]);

        $settings = PlatformSetting::current();
        $password = $data['smtp_password'] ?? null;
        unset($data['smtp_password']);

        $settings->fill($data);
        if (is_string($password) && trim($password) !== '') {
            $settings->smtp_password_enc = Crypt::encryptString(trim($password));
        }
        $settings->save();
        PlatformSetting::invalidateCache();

        AuditLogger::record('platform.settings_updated', 'platform_setting', (string) $settings->id, array_keys($data), $request->attributes->get('auth_user'), $request);

        return response()->json(['settings' => $settings->fresh()]);
    }

    public function sendTestEmail(Request $request): JsonResponse
    {
        $data = $request->validate([
            'to' => ['required', 'email'],
        ]);

        $res = SmtpMailer::sendTest($data['to']);
        AuditLogger::record('platform.smtp_test', 'platform_setting', '1', ['to' => $data['to'], 'ok' => $res['ok']], $request->attributes->get('auth_user'), $request);

        return response()->json($res, $res['ok'] ? 200 : 422);
    }

    public function profile(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        return response()->json([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role->value,
            'avatar_url' => $user->avatar_url,
            'permissions' => $user->effectivePermissions(),
        ]);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
        ]);

        if (isset($data['name'])) {
            $user->name = $data['name'];
        }
        if (array_key_exists('avatar_url', $data)) {
            $user->avatar_url = $data['avatar_url'];
        }
        $user->save();

        AuditLogger::record('account.profile_updated', 'user', (string) $user->id, [], $user, $request);

        return response()->json([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role->value,
            'avatar_url' => $user->avatar_url,
            'permissions' => $user->effectivePermissions(),
        ]);
    }

    public function changePassword(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        /** @var AuthToken|null $curToken */
        $curToken = $request->attributes->get('auth_token');

        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => [
                'required',
                'string',
                'confirmed',
                new StrongPassword($user->email, $user->name),
            ],
        ]);

        if (!Hash::check($data['current_password'], $user->password)) {
            return response()->json(['error' => 'invalid_password', 'message' => 'Current password does not match.'], 422);
        }

        if (Hash::check($data['new_password'], $user->password)) {
            return response()->json(['error' => 'password_reused', 'message' => 'New password must be different from your current password.'], 422);
        }

        $user->password = $data['new_password'];
        $user->save();

        // Revoke all other active sessions on password rotation and unlink their Redis fast-path keys
        $otherHashes = AuthToken::where('user_id', $user->id)
            ->when($curToken, fn ($q) => $q->where('id', '!=', $curToken->id))
            ->whereNull('revoked_at')
            ->pluck('token_hash')
            ->map(fn (string $h) => "stockly:sess:{$h}")
            ->all();
        RedisStore::unlink($otherHashes);
        AuthToken::where('user_id', $user->id)
            ->when($curToken, fn ($q) => $q->where('id', '!=', $curToken->id))
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);

        SmtpMailer::send(
            $user->email,
            'Your Stockly Password Was Updated',
            "Hello {$user->name},\n\nYour password was changed in Account & Settings and all other active sessions were signed out.",
            'res.users',
            $user->id,
        );

        AuditLogger::record('account.password_changed', 'user', (string) $user->id, [], $user, $request);

        return response()->json(['updated' => true]);
    }

    public function sessions(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        /** @var AuthToken|null $cur */
        $cur = $request->attributes->get('auth_token');

        $tokens = AuthToken::where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->where('expires_at', '>', now())
            ->latest('id')
            ->limit(25)
            ->get()
            ->map(fn (AuthToken $t) => [
                'id' => $t->id,
                'name' => $t->name,
                'current' => $cur && $cur->id === $t->id,
                'last_used_at' => $t->last_used_at?->toIso8601String(),
                'expires_at' => $t->expires_at?->toIso8601String(),
                'created_at' => $t->created_at?->toIso8601String(),
            ]);

        return response()->json(['data' => $tokens]);
    }

    public function revokeSession(int $id, Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        $token = AuthToken::where('user_id', $user->id)->findOrFail($id);
        RedisStore::unlink("stockly:sess:{$token->token_hash}");
        $token->revoked_at = now();
        $token->save();

        return response()->json(['revoked' => true, 'id' => $id]);
    }

    public function revokeOtherSessions(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->attributes->get('auth_user');
        /** @var AuthToken|null $cur */
        $cur = $request->attributes->get('auth_token');

        $hashes = AuthToken::where('user_id', $user->id)
            ->when($cur, fn ($q) => $q->where('id', '!=', $cur->id))
            ->whereNull('revoked_at')
            ->pluck('token_hash')
            ->map(fn (string $h) => "stockly:sess:{$h}")
            ->all();
        RedisStore::unlink($hashes);

        $count = AuthToken::where('user_id', $user->id)
            ->when($cur, fn ($q) => $q->where('id', '!=', $cur->id))
            ->whereNull('revoked_at')
            ->update(['revoked_at' => now()]);

        AuditLogger::record('account.sessions_revoked_others', 'user', (string) $user->id, ['revoked_count' => $count], $user, $request);

        return response()->json(['revoked_count' => $count]);
    }

    public function redisStats(): JsonResponse
    {
        return response()->json(RedisStore::stats());
    }
}
