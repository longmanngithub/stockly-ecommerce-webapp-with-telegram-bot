<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequirePermission
{
    public function handle(Request $request, Closure $next, string $permission): Response
    {
        if ($request->attributes->get('is_internal_service') === true && !$request->attributes->has('auth_user')) {
            return $next($request);
        }

        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if (!$user) {
            return response()->json([
                'error' => 'unauthenticated',
                'message' => 'Authentication required.',
            ], 401);
        }

        if (!$user->is_active) {
            return response()->json([
                'error' => 'account_disabled',
                'message' => 'This user account has been disabled.',
            ], 403);
        }

        $allowed = array_values(array_filter(array_map('trim', explode('|', $permission))));
        foreach ($allowed as $perm) {
            if ($user->hasPermission($perm)) {
                return $next($request);
            }
        }

        return response()->json([
            'error' => 'forbidden',
            'message' => "Missing required permission: {$permission}",
        ], 403);
    }
}
