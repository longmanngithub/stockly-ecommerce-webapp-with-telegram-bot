<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PartnerController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json(['status' => 'ok', 'service' => 'orders-laravel']));

Route::prefix('auth')->group(function (): void {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::get('/me', [AuthController::class, 'me']);
});

Route::get('/partners', [PartnerController::class, 'index']);
Route::post('/partners', [PartnerController::class, 'store']);
Route::post('/partners/link-telegram', [PartnerController::class, 'linkTelegram']);

Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);
Route::get('/orders/{idOrRef}', [OrderController::class, 'show']);
Route::post('/orders/{idOrRef}/confirm', [OrderController::class, 'confirm']);
Route::post('/orders/{idOrRef}/deliver', [OrderController::class, 'deliver']);
Route::post('/orders/{idOrRef}/cancel', [OrderController::class, 'cancel']);
Route::post('/orders/{idOrRef}/lock', [OrderController::class, 'lock']);
Route::post('/orders/{idOrRef}/unlock', [OrderController::class, 'unlock']);

Route::get('/notifications', [NotificationController::class, 'index']);
