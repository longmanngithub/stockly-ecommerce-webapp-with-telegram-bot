<?php

namespace App\Http\Controllers;

use App\Models\PlatformSetting;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

final class OnboardingController extends Controller
{
    public function status(): JsonResponse
    {
        $settings = PlatformSetting::current();

        return response()->json([
            'completed' => (bool) $settings->onboarding_completed_at,
            'completed_at' => $settings->onboarding_completed_at?->toIso8601String(),
            'settings' => $settings,
        ]);
    }

    public function complete(Request $request): JsonResponse
    {
        $data = $request->validate([
            'company_name' => ['required', 'string', 'max:120'],
            'company_logo_url' => ['nullable', 'string', 'max:512'],
            'currency' => ['required', 'string', 'max:8'],
            'default_tax_rate' => ['nullable', 'numeric', 'min:0', 'max:50'],
            'country_code' => ['required', 'string', 'max:8'],
            'timezone' => ['nullable', 'string', 'max:64'],
            'default_warehouse_code' => ['nullable', 'string', 'max:16'],
            'default_warehouse_name' => ['nullable', 'string', 'max:120'],
            'default_supplier_name' => ['nullable', 'string', 'max:120'],
            'default_supplier_email' => ['nullable', 'email', 'max:120'],
            'auto_replenish_enabled' => ['nullable', 'boolean'],
            's3_enabled' => ['nullable', 'boolean'],
            'telegram_bot_username' => ['nullable', 'string', 'max:80'],
        ]);

        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $settings = PlatformSetting::current();
        if ($settings->onboarding_completed_at !== null) {
            return response()->json([
                'error' => 'onboarding_already_completed',
                'message' => 'Platform setup has already been completed and can only be run once.',
            ], 409);
        }
        $settings->fill([
            'company_name' => $data['company_name'],
            'company_logo_url' => $data['company_logo_url'] ?? $settings->company_logo_url,
            'currency' => strtoupper($data['currency']),
            'default_tax_rate' => (float) ($data['default_tax_rate'] ?? $settings->default_tax_rate),
            'country_code' => strtoupper($data['country_code']),
            'timezone' => $data['timezone'] ?? 'UTC',
            'default_warehouse_code' => strtoupper($data['default_warehouse_code'] ?? 'WH'),
            'auto_replenish_enabled' => $data['auto_replenish_enabled'] ?? true,
            's3_enabled' => $data['s3_enabled'] ?? true,
            'telegram_bot_username' => $data['telegram_bot_username'] ?? $settings->telegram_bot_username,
            'onboarding_completed_at' => now(),
            'onboarding_completed_by' => $actor?->id,
        ]);
        $settings->save();

        // Optionally provision custom warehouse / supplier in Go Inventory service
        $invUrl = rtrim((string) config('services.inventory.url', ''), '/');
        $secret = trim((string) config('services.internal_secret', ''));
        if ($invUrl !== '' && !empty($data['default_warehouse_name']) && strtoupper($data['default_warehouse_code'] ?? 'WH') !== 'WH') {
            try {
                Http::baseUrl($invUrl)->timeout(2)
                    ->withHeaders($secret ? ['X-Internal-Secret' => $secret] : [])
                    ->post('/api/v1/warehouses', [
                        'code' => strtoupper($data['default_warehouse_code']),
                        'name' => $data['default_warehouse_name'],
                    ]);
            } catch (\Throwable) {
            }
        }
        if ($invUrl !== '' && !empty($data['default_supplier_name'])) {
            try {
                Http::baseUrl($invUrl)->timeout(2)
                    ->withHeaders($secret ? ['X-Internal-Secret' => $secret] : [])
                    ->post('/api/v1/suppliers', [
                        'name' => $data['default_supplier_name'],
                        'email' => $data['default_supplier_email'] ?? '',
                        'country_code' => strtoupper($data['country_code']),
                    ]);
            } catch (\Throwable) {
            }
        }

        AuditLogger::record('platform.onboarding_completed', 'platform_setting', (string) $settings->id, [
            'company_name' => $settings->company_name,
            'currency' => $settings->currency,
        ], $actor, $request);

        return response()->json(['completed' => true, 'settings' => $settings]);
    }
}
