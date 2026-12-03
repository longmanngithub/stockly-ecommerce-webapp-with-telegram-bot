<?php

namespace App\Http\Controllers;

use App\Models\AuthToken;
use App\Models\PlatformSetting;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
        ]);

        $settings = PlatformSetting::current();
        $settings->fill($data);
        $settings->save();

        AuditLogger::record('platform.settings_updated', 'platform_setting', (string) $settings->id, $data, $request->attributes->get('auth_user'), $request);

        return response()->json(['settings' => $settings]);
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
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'new_password' => ['required', 'string', 'min:8'],
        ]);

        if (!Hash::check($data['current_password'], $user->password)) {
            return response()->json(['error' => 'invalid_password', 'message' => 'Current password does not match.'], 422);
        }

        $user->password = $data['new_password'];
        $user->save();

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
        $token->revoked_at = now();
        $token->save();

        return response()->json(['revoked' => true, 'id' => $id]);
    }
}
