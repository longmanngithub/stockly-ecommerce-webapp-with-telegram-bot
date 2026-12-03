<?php

namespace App\Http\Middleware;

use App\Models\AuthToken;
use Closure;
use Illuminate\Http\Request;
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
            $token = AuthToken::with('user.partner')->where('token_hash', $hash)->first();
            if ($token && $token->isActive() && $token->user) {
                $token->forceFill(['last_used_at' => now()])->save();
                $request->attributes->set('auth_user', $token->user);
                $request->attributes->set('auth_token', $token);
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
