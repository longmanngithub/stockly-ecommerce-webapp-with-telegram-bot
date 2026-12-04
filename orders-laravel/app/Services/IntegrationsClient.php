<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

/**
 * Fetches live provider credentials from the isolated integrations-go Vault service
 * with version-busted Redis caching and automatic env/config fallback.
 */
final class IntegrationsClient
{
    /**
     * @return array{enabled: bool, source: string, public_config: array<string, string>, secrets: array<string, string>}
     */
    public static function get(string $provider): array
    {
        if (app()->environment('testing') || defined('PHPUNIT_COMPOSER_INSTALL')) {
            return ['enabled' => false, 'source' => 'env', 'public_config' => [], 'secrets' => []];
        }

        $baseUrl = rtrim((string) config('services.integrations.url', ''), '/');
        if ($baseUrl === '') {
            return ['enabled' => false, 'source' => 'env', 'public_config' => [], 'secrets' => []];
        }

        $ver = RedisStore::getString('stockly:integrations:ver', '1');
        $cacheKey = "stockly:int:v{$ver}:{$provider}";
        $cached = RedisStore::getJson($cacheKey);
        if (is_array($cached) && isset($cached['public_config'], $cached['secrets'])) {
            return $cached;
        }

        $secret = trim((string) config('services.internal_secret', ''));
        try {
            $req = Http::timeout(2.5)->acceptJson();
            if ($secret !== '') {
                $req = $req->withHeaders(['X-Internal-Secret' => $secret]);
            }
            $res = $req->get("{$baseUrl}/internal/v1/runtime/" . urlencode($provider));
            if ($res->successful()) {
                $body = $res->json();
                if (is_array($body)) {
                    $normalized = [
                        'enabled' => (bool) ($body['enabled'] ?? false),
                        'source' => (string) ($body['source'] ?? 'env'),
                        'public_config' => is_array($body['public_config'] ?? null) ? $body['public_config'] : [],
                        'secrets' => is_array($body['secrets'] ?? null) ? $body['secrets'] : [],
                    ];
                    RedisStore::setJson($cacheKey, $normalized, 10, false);
                    return $normalized;
                }
            }
        } catch (\Throwable) {
            // Fall back cleanly to container environment config when Vault is temporarily unavailable
        }

        return ['enabled' => false, 'source' => 'env', 'public_config' => [], 'secrets' => []];
    }

    public static function isDisabled(string $provider): bool
    {
        $cfg = self::get($provider);
        return ($cfg['source'] ?? 'env') === 'vault' && !($cfg['enabled'] ?? false);
    }

    public static function secret(string $provider, string $key, string $fallback = ''): string
    {
        $cfg = self::get($provider);
        if (($cfg['source'] ?? 'env') === 'vault' && !($cfg['enabled'] ?? false)) {
            return '';
        }
        $val = trim((string) ($cfg['secrets'][$key] ?? ''));
        return $val !== '' ? $val : trim($fallback);
    }

    public static function publicVal(string $provider, string $key, string $fallback = ''): string
    {
        $cfg = self::get($provider);
        if (($cfg['source'] ?? 'env') === 'vault' && !($cfg['enabled'] ?? false)) {
            return '';
        }
        $val = trim((string) ($cfg['public_config'][$key] ?? ''));
        return $val !== '' ? $val : trim($fallback);
    }
}
