<?php

use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PartnerController;
use App\Http\Middleware\AuthenticateEnterpriseRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json(['status' => 'ok', 'service' => 'orders-laravel']));
Route::get('/healthz', fn () => response()->json(['status' => 'ok', 'service' => 'orders-laravel']));

Route::get('/readyz', function () {
    try {
        DB::select('SELECT 1');
        $redisStatus = 'skipped';
        if (config('queue.default') === 'redis') {
            Redis::connection()->ping();
            $redisStatus = 'connected';
        }
        return response()->json([
            'status' => 'ready',
            'service' => 'orders-laravel',
            'database' => 'connected',
            'redis' => $redisStatus,
        ]);
    } catch (\Throwable $e) {
        return response()->json([
            'status' => 'unready',
            'service' => 'orders-laravel',
            'error' => 'dependency_unavailable',
        ], 503);
    }
});

// Public auth endpoints with brute-force throttling
Route::prefix('auth')->middleware('throttle:30,1')->group(function (): void {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/reset-password', [AuthController::class, 'resetPassword']);
    Route::post('/telegram', [AuthController::class, 'telegramWidgetLogin']);
    Route::post('/telegram-code/issue', [AuthController::class, 'issueTelegramCode']);
    Route::post('/telegram-code/verify', [AuthController::class, 'verifyTelegramCode']);
});

// Authenticated session & enterprise API routes
Route::middleware([AuthenticateEnterpriseRequest::class, 'throttle:120,1'])->group(function (): void {
    Route::prefix('auth')->group(function (): void {
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::post('/refresh', [AuthController::class, 'refresh']);
    });

    // Customer-accessible (scoped strictly to own partner_id) + Staff/Internal
    Route::get('/orders', [OrderController::class, 'index']);
    Route::post('/orders', [OrderController::class, 'store']);
    Route::get('/orders/{idOrRef}', [OrderController::class, 'show']);
    Route::post('/orders/{idOrRef}/cancel', [OrderController::class, 'cancel']);

    // Staff & Internal-only endpoints
    Route::middleware('role:admin,salesman,inventory_user')->group(function (): void {
        Route::post('/orders/{idOrRef}/confirm', [OrderController::class, 'confirm']);
        Route::post('/orders/{idOrRef}/deliver', [OrderController::class, 'deliver']);
        Route::post('/orders/{idOrRef}/lock', [OrderController::class, 'lock']);
        Route::post('/orders/{idOrRef}/unlock', [OrderController::class, 'unlock']);

        Route::get('/partners', [PartnerController::class, 'index']);
        Route::post('/partners', [PartnerController::class, 'store']);
        Route::post('/partners/link-telegram', [PartnerController::class, 'linkTelegram']);

        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::get('/audit-logs', [AuditLogController::class, 'index']);
    });
});
