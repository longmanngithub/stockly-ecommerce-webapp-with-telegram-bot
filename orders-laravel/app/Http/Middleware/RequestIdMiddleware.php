<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class RequestIdMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $reqId = $request->header('X-Request-ID') ?: Str::random(16);
        $request->attributes->set('request_id', $reqId);

        /** @var Response $response */
        $response = $next($request);
        $response->headers->set('X-Request-ID', $reqId);

        return $response;
    }
}
