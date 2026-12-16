<?php

namespace App\Http\Middleware;

use App\Models\AuthToken;
use App\Models\User;
use App\Services\RedisStore;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateEnterpriseRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));

        if ($configuredSecret !== '' && $providedSecret !== '' && hash_equals($configuredSecret, $providedSecret)) {
            $request->attributes->set('is_internal_service', true);
        }

        $bearer = $request->bearerToken();
        if ($bearer) {
            $hash = hash('sha256', $bearer);
            $cacheKey = "stockly:sess:{$hash}";
            $cached = RedisStore::getJson($cacheKey);

            if (is_array($cached) && !empty($cached['token_id']) && !empty($cached['user_id'])) {
                $exp = !empty($cached['expires_at']) ? Carbon::parse($cached['expires_at']) : null;
                if (!$exp || $exp->isFuture()) {
                    $user = User::with(['partner', 'roles', 'permissionOverrides'])->find((int) $cached['user_id']);
                    if ($user && ($user->is_active ?? true)) {
                        $token = AuthToken::find((int) $cached['token_id']);
                        if ($token && $token->isActive()) {
                            if (RedisStore::touchOnce("stockly:sess:touch:{$token->id}", 60)) {
                                $token->forceFill(['last_used_at' => now()])->save();
                            }
                            $request->attributes->set('auth_user', $user);
                            $request->attributes->set('auth_token', $token);
                            $request->setUserResolver(static fn () => $user);
                            return $next($request);
                        }
                    }
                }
                RedisStore::unlink($cacheKey);
            }

            $token = AuthToken::with(['user.partner', 'user.roles', 'user.permissionOverrides'])
                ->where('token_hash', $hash)
                ->first();
            if ($token && $token->isActive() && $token->user && ($token->user->is_active ?? true)) {
                $ttlRemaining = $token->expires_at
                    ? max(60, min(RedisStore::TTL_SESSION, (int) now()->diffInSeconds($token->expires_at, false)))
                    : RedisStore::TTL_SESSION;
                RedisStore::setJson($cacheKey, [
                    'token_id' => $token->id,
                    'user_id' => $token->user_id,
                    'expires_at' => $token->expires_at?->toIso8601String(),
                ], $ttlRemaining);

                if (RedisStore::touchOnce("stockly:sess:touch:{$token->id}", 60)) {
                    $token->forceFill(['last_used_at' => now()])->save();
                }
                $request->attributes->set('auth_user', $token->user);
                $request->attributes->set('auth_token', $token);
                $request->setUserResolver(static fn () => $token->user);
                return $next($request);
            }
            if (!$request->attributes->get('is_internal_service')) {
                return response()->json([
                    'error' => 'invalid_or_expired_token',
                    'message' => 'Authentication token is invalid or expired.',
                ], 401);
            }
        }

        if ($request->attributes->get('is_internal_service')) {
            return $next($request);
        }

        return response()->json([
            'error' => 'unauthenticated',
            'message' => 'Authentication required.',
        ], 401);
    }
}
