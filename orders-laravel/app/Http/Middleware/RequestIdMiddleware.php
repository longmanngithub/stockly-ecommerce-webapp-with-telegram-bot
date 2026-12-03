<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class RequestIdMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $start = microtime(true);
        $reqId = $request->header('X-Request-ID') ?: Str::random(16);
        $request->attributes->set('request_id', $reqId);

        /** @var Response $response */
        $response = $next($request);
        $response->headers->set('X-Request-ID', $reqId);

        if (!app()->runningUnitTests()) {
            $durMs = (int) round((microtime(true) - $start) * 1000);
            Log::info('http_request', [
                'service' => 'orders-laravel',
                'request_id' => $reqId,
                'method' => $request->method(),
                'path' => $request->path(),
                'status' => $response->getStatusCode(),
                'duration_ms' => $durMs,
                'ip' => $request->ip(),
            ]);
        }

        return $response;
    }
}
