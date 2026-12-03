<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireRoles
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        if ($request->attributes->get('is_internal_service') === true) {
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

        if ($user->role === \App\Enums\UserRole::SuperAdmin) {
            return $next($request);
        }

        if (!empty($roles) && !in_array($user->role->value, $roles, true)) {
            return response()->json([
                'error' => 'forbidden',
                'message' => 'You do not have permission to perform this action.',
            ], 403);
        }

        return $next($request);
    }
}
