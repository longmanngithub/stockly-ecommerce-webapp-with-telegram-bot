<?php

use App\Exceptions\InventoryServiceException;
use App\Exceptions\OrderLockedException;
use App\Exceptions\OutOfStockException;
use App\Http\Middleware\AuthenticateEnterpriseRequest;
use App\Http\Middleware\RequestIdMiddleware;
use App\Http\Middleware\RequirePermission;
use App\Http\Middleware\RequireRoles;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->api(prepend: [
            RequestIdMiddleware::class,
        ]);
        $middleware->prependToPriorityList(
            [
                \Illuminate\Routing\Middleware\ThrottleRequests::class,
                \Illuminate\Routing\Middleware\ThrottleRequestsWithRedis::class,
            ],
            AuthenticateEnterpriseRequest::class,
        );
        $middleware->alias([
            'role' => RequireRoles::class,
            'permission' => RequirePermission::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->render(function (OutOfStockException $e, Request $request) {
            return response()->json([
                'error' => 'out_of_stock',
                'message' => $e->getMessage(),
                'sku' => $e->sku,
            ], 422);
        });

        $exceptions->render(function (OrderLockedException $e, Request $request) {
            return response()->json([
                'error' => 'order_locked',
                'message' => $e->getMessage(),
            ], 409);
        });

        $exceptions->render(function (InventoryServiceException $e, Request $request) {
            return response()->json([
                'error' => 'inventory_error',
                'message' => $e->getMessage(),
            ], 422);
        });
    })->create();
