<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Str;

/**
 * Production-hardened Redis utility following Redis best practices:
 * - Atomic SET key val EX ttl with 10% jitter to prevent stampedes
 * - Non-blocking UNLINK for evictions/invalidations
 * - Atomic NX PX locks with Lua check-and-delete release
 * - Graceful Cache facade fallback during isolated unit tests (SQLite/array)
 */
final class RedisStore
{
    public const TTL_SESSION = 900;        // 15m sliding session fast-path
    public const TTL_RBAC = 180;           // 3m effective permission cache
    public const TTL_SETTINGS = 300;       // 5m platform settings cache
    public const TTL_CART_USER = 604800;   // 7d sliding authenticated shopping bag
    public const TTL_CART_GUEST = 86400;   // 24h sliding guest shopping bag

    private static function useArrayFallback(): bool
    {
        return app()->environment('testing') || config('cache.default') === 'array';
    }

    public static function available(): bool
    {
        if (self::useArrayFallback()) {
            return false;
        }
        try {
            $pong = Redis::connection()->ping();
            return $pong === true || strtoupper((string) $pong) === 'PONG' || str_contains((string) $pong, 'PONG');
        } catch (\Throwable) {
            return false;
        }
    }

    public static function ttlWithJitter(int $seconds): int
    {
        if ($seconds <= 1) {
            return max(1, $seconds);
        }
        $jitterMax = max(1, intdiv($seconds, 10));
        return $seconds + random_int(0, $jitterMax);
    }

    public static function getString(string $key, string $default = ''): string
    {
        if (self::useArrayFallback()) {
            $val = Cache::get($key);
            return is_string($val) || is_numeric($val) ? (string) $val : $default;
        }
        try {
            $raw = Redis::connection()->get($key);
            if ($raw === null || $raw === false || $raw === '') {
                return $default;
            }
            return (string) $raw;
        } catch (\Throwable) {
            $val = Cache::get($key);
            return is_string($val) || is_numeric($val) ? (string) $val : $default;
        }
    }

    public static function getJson(string $key): ?array
    {
        if (self::useArrayFallback()) {
            $cached = Cache::get($key);
            return is_array($cached) ? $cached : null;
        }
        try {
            $raw = Redis::connection()->get($key);
            if (is_string($raw) && $raw !== '') {
                $decoded = json_decode($raw, true);
                return is_array($decoded) ? $decoded : null;
            }
            return null;
        } catch (\Throwable) {
            $cached = Cache::get($key);
            return is_array($cached) ? $cached : null;
        }
    }

    public static function setJson(string $key, array $value, int $ttlSeconds, bool $applyJitter = true): void
    {
        $ttl = $applyJitter ? self::ttlWithJitter($ttlSeconds) : max(1, $ttlSeconds);
        if (self::useArrayFallback()) {
            Cache::put($key, $value, $ttl);
            return;
        }
        $encoded = json_encode($value);
        if ($encoded === false) {
            return;
        }

        try {
            Redis::connection()->set($key, $encoded, 'EX', $ttl);
        } catch (\Throwable) {
            Cache::put($key, $value, $ttl);
        }
    }

    /**
     * @param string|string[] $keys
     */
    public static function unlink(string|array $keys): void
    {
        $list = array_values(array_filter(is_array($keys) ? $keys : [$keys], fn ($k) => is_string($k) && $k !== ''));
        if ($list === []) {
            return;
        }

        if (self::useArrayFallback()) {
            foreach ($list as $k) {
                Cache::forget($k);
            }
            return;
        }

        try {
            $conn = Redis::connection();
            if (method_exists($conn, 'unlink')) {
                $conn->unlink(...$list);
            } else {
                $conn->del(...$list);
            }
        } catch (\Throwable) {
            foreach ($list as $k) {
                Cache::forget($k);
            }
        }
    }

    public static function touchOnce(string $key, int $ttlSeconds = 60): bool
    {
        if (self::useArrayFallback()) {
            return Cache::add($key, 1, max(1, $ttlSeconds));
        }
        try {
            $ok = Redis::connection()->set($key, '1', 'EX', max(1, $ttlSeconds), 'NX');
            return (bool) $ok;
        } catch (\Throwable) {
            return Cache::add($key, 1, max(1, $ttlSeconds));
        }
    }

    public static function acquireLock(string $key, int $ttlMs = 15000): ?string
    {
        $token = Str::random(24);
        $ms = max(500, $ttlMs);
        if (self::useArrayFallback()) {
            $acquired = Cache::add($key, $token, (int) ceil($ms / 1000));
            return $acquired ? $token : null;
        }
        try {
            $ok = Redis::connection()->set($key, $token, 'PX', $ms, 'NX');
            return $ok ? $token : null;
        } catch (\Throwable) {
            $acquired = Cache::add($key, $token, (int) ceil($ms / 1000));
            return $acquired ? $token : null;
        }
    }

    public static function acquireBlockingLock(string $key, int $ttlMs = 15000, int $waitMs = 10000): ?string
    {
        $deadline = microtime(true) + (max(0, $waitMs) / 1000);
        do {
            $token = self::acquireLock($key, $ttlMs);
            if ($token !== null) {
                return $token;
            }
            if ($waitMs <= 0 || microtime(true) >= $deadline) {
                break;
            }
            usleep(100_000);
        } while (true);

        return null;
    }

    public static function publishEvent(string $type, array $payload = []): void
    {
        if (self::useArrayFallback()) {
            return;
        }
        $encoded = json_encode(array_merge($payload, [
            'type' => $type,
            'ts' => now()->toIso8601String(),
        ]));
        if ($encoded === false) {
            return;
        }
        try {
            Redis::connection()->publish('stockly:events', $encoded);
        } catch (\Throwable) {
            // Live SSE push is best-effort
        }
    }

    public static function releaseLock(string $key, ?string $token): void
    {
        if (!$token) {
            return;
        }

        if (self::useArrayFallback()) {
            if (Cache::get($key) === $token) {
                Cache::forget($key);
            }
            return;
        }

        $lua = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
        try {
            Redis::connection()->eval($lua, 1, $key, $token);
        } catch (\Throwable) {
            if (Cache::get($key) === $token) {
                Cache::forget($key);
            }
        }
    }

    public static function rbacEpoch(): int
    {
        $key = 'stockly:rbac:epoch';
        if (self::useArrayFallback()) {
            return max(1, (int) Cache::get($key, 1));
        }
        try {
            $val = Redis::connection()->get($key);
            if ($val === null || $val === false) {
                Redis::connection()->set($key, '1', 'NX');
                return 1;
            }
            return max(1, (int) $val);
        } catch (\Throwable) {
            return max(1, (int) Cache::get($key, 1));
        }
    }

    public static function bumpRbacEpoch(): int
    {
        $key = 'stockly:rbac:epoch';
        if (self::useArrayFallback()) {
            $next = self::rbacEpoch() + 1;
            Cache::forever($key, $next);
            return $next;
        }
        try {
            return (int) Redis::connection()->incr($key);
        } catch (\Throwable) {
            $next = self::rbacEpoch() + 1;
            Cache::forever($key, $next);
            return $next;
        }
    }

    public static function stats(): array
    {
        $policies = [
            ['key_pattern' => 'stockly:sess:{hash}', 'ttl_seconds' => self::TTL_SESSION, 'purpose' => 'Session fast-path cache & 60s activity debounce'],
            ['key_pattern' => 'stockly:rbac:v{epoch}:u:{id}', 'ttl_seconds' => self::TTL_RBAC, 'purpose' => 'OPA effective permissions union cache'],
            ['key_pattern' => 'stockly:settings:current', 'ttl_seconds' => self::TTL_SETTINGS, 'purpose' => 'Platform & SMTP settings read-through cache'],
            ['key_pattern' => 'stockly:cart:u:{id}', 'ttl_seconds' => self::TTL_CART_USER, 'purpose' => 'Authenticated shopping bag (7-day sliding TTL)'],
            ['key_pattern' => 'stockly:cart:g:{guest}', 'ttl_seconds' => self::TTL_CART_GUEST, 'purpose' => 'Guest shopping bag (24-hour sliding TTL)'],
            ['key_pattern' => 'stockly:lock:order_pay:{id}', 'ttl_seconds' => 15, 'purpose' => 'Distributed payment confirmation lock'],
        ];

        try {
            $info = Redis::connection()->info();
            $stats = is_array($info['Stats'] ?? null) ? $info['Stats'] : $info;
            $memory = is_array($info['Memory'] ?? null) ? $info['Memory'] : $info;
            $clients = is_array($info['Clients'] ?? null) ? $info['Clients'] : $info;
            $server = is_array($info['Server'] ?? null) ? $info['Server'] : $info;

            $hits = (int) ($stats['keyspace_hits'] ?? 0);
            $misses = (int) ($stats['keyspace_misses'] ?? 0);
            $totalOps = $hits + $misses;
            $hitRate = $totalOps > 0 ? round(($hits / $totalOps) * 100, 1) : 100.0;

            return [
                'connected' => true,
                'driver' => config('database.redis.client', 'phpredis'),
                'cache_store' => config('cache.default'),
                'queue_driver' => config('queue.default'),
                'version' => $server['redis_version'] ?? 'unknown',
                'uptime_seconds' => (int) ($server['uptime_in_seconds'] ?? 0),
                'connected_clients' => (int) ($clients['connected_clients'] ?? 0),
                'used_memory_human' => (string) ($memory['used_memory_human'] ?? 'N/A'),
                'keyspace_hits' => $hits,
                'keyspace_misses' => $misses,
                'hit_rate_pct' => $hitRate,
                'rbac_epoch' => self::rbacEpoch(),
                'ttl_policies' => $policies,
            ];
        } catch (\Throwable) {
            return [
                'connected' => false,
                'driver' => config('database.redis.client', 'phpredis'),
                'cache_store' => config('cache.default'),
                'queue_driver' => config('queue.default'),
                'version' => 'unavailable',
                'uptime_seconds' => 0,
                'connected_clients' => 0,
                'used_memory_human' => 'N/A',
                'keyspace_hits' => 0,
                'keyspace_misses' => 0,
                'hit_rate_pct' => 0,
                'rbac_epoch' => self::rbacEpoch(),
                'ttl_policies' => $policies,
            ];
        }
    }
}
