<?php

use App\Http\Controllers\AccountingConfigController;
use App\Http\Controllers\ActivityController;
use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CartController;
use App\Http\Controllers\CrmConfigController;
use App\Http\Controllers\CrmController;
use App\Http\Controllers\InvoiceController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\OnboardingController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PartnerController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\QuotationTemplateController;
use App\Http\Controllers\RoleManagementController;
use App\Http\Controllers\ScheduledJobController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\StaffInvitationController;
use App\Http\Controllers\UserManagementController;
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
Route::prefix('auth')->group(function (): void {
    Route::middleware('throttle:30,1,auth_public')->group(function (): void {
        Route::post('/register', [AuthController::class, 'register']);
        Route::post('/login', [AuthController::class, 'login']);
        Route::post('/telegram', [AuthController::class, 'telegramWidgetLogin']);
        Route::post('/telegram-webapp', [AuthController::class, 'telegramWebAppLogin']);
        Route::get('/telegram-identity', [AuthController::class, 'telegramIdentity']);
        Route::post('/telegram-code/issue', [AuthController::class, 'issueTelegramCode']);
        Route::post('/telegram-code/verify', [AuthController::class, 'verifyTelegramCode']);
        Route::post('/telegram-login-request', [AuthController::class, 'createTelegramLoginRequest']);
        Route::get('/telegram-login-request/{token}', [AuthController::class, 'pollTelegramLoginRequest']);
        Route::post('/telegram-login-request/{token}/decide', [AuthController::class, 'decideTelegramLoginRequest']);
        Route::post('/telegram-login-request/{token}/exchange', [AuthController::class, 'exchangeTelegramLoginRequest']);
        Route::get('/invitations/verify', [StaffInvitationController::class, 'verify']);
        Route::post('/invitations/accept', [StaffInvitationController::class, 'accept']);
        Route::post('/invitations/accept-telegram', [StaffInvitationController::class, 'acceptViaTelegram']);
    });
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1,auth_forgot');
    Route::get('/reset-password/verify', [AuthController::class, 'verifyResetToken'])->middleware('throttle:15,1,auth_reset_verify');
    Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:10,1,auth_reset');
});

// Public signed webhook endpoints (verified cryptographically over raw payload)
Route::post('/webhooks/cutluy', [PaymentController::class, 'cutLuyWebhook'])->middleware('throttle:120,1,webhooks');
Route::post('/webhooks/stripe', [PaymentController::class, 'stripeWebhook'])->middleware('throttle:120,1,webhooks');

// Public rate-limited CRM external lead capture (storefront quote requests + internal Telegram bot)
Route::post('/public/crm/leads', [CrmController::class, 'publicCapture'])->middleware('throttle:10,1,crm_public_capture');

// Redis-backed persistent shopping cart (supports both authenticated Bearer tokens & guest X-Cart-Guest-Id)
Route::get('/cart', [CartController::class, 'show'])->middleware('throttle:120,1');
Route::put('/cart', [CartController::class, 'update'])->middleware('throttle:120,1');
Route::delete('/cart', [CartController::class, 'clear'])->middleware('throttle:120,1');

// Authenticated session & enterprise API routes
Route::middleware([AuthenticateEnterpriseRequest::class, 'throttle:120,1'])->group(function (): void {
    Route::prefix('auth')->group(function (): void {
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::post('/refresh', [AuthController::class, 'refresh']);
    });

    // Self-service account management (all authenticated users)
    Route::get('/account/profile', [SettingsController::class, 'profile']);
    Route::patch('/account/profile', [SettingsController::class, 'updateProfile']);
    Route::post('/account/password', [SettingsController::class, 'changePassword']);
    Route::get('/account/sessions', [SettingsController::class, 'sessions']);
    Route::post('/account/sessions/revoke-others', [SettingsController::class, 'revokeOtherSessions']);
    Route::delete('/account/sessions/{id}', [SettingsController::class, 'revokeSession']);

    // Customer-accessible (scoped strictly to own partner_id) + Staff/Internal
    Route::get('/orders', [OrderController::class, 'index']);
    Route::post('/orders', [OrderController::class, 'store']);
    Route::get('/orders/{idOrRef}', [OrderController::class, 'show']);
    Route::post('/orders/{idOrRef}/cancel', [OrderController::class, 'cancel']);
    Route::get('/invoices', [InvoiceController::class, 'index']);

    // Customer & Staff Checkout Payments (Stripe Sandbox & CutLuy KHQR USD)
    Route::post('/payments/stripe/checkout', [PaymentController::class, 'createStripeCheckout']);
    Route::get('/payments/stripe/verify', [PaymentController::class, 'verifyStripeSession']);
    Route::post('/payments/stripe/intent', [PaymentController::class, 'createStripeIntent']);
    Route::get('/payments/stripe/verify-intent', [PaymentController::class, 'verifyStripeIntent']);
    Route::post('/payments/cutluy/create', [PaymentController::class, 'createCutLuyPayment']);
    Route::get('/payments/status/{orderRef}', [PaymentController::class, 'paymentStatus']);
    Route::get('/payments/cutluy/usage', [PaymentController::class, 'cutLuyUsage'])->middleware('permission:accounting.read');

    // Fine-grained permission-protected operational & administrative routes
    Route::post('/orders/{idOrRef}/confirm', [OrderController::class, 'confirm'])->middleware('permission:orders.write');
    Route::post('/orders/{idOrRef}/send-quotation', [OrderController::class, 'sendQuotation'])->middleware('permission:orders.write');
    Route::post('/orders/{idOrRef}/accept', [OrderController::class, 'accept'])->middleware('permission:orders.write');
    Route::post('/orders/{idOrRef}/duplicate', [OrderController::class, 'duplicate'])->middleware('permission:orders.write');
    Route::post('/orders/{idOrRef}/add-optional', [OrderController::class, 'addOptional'])->middleware('permission:orders.write');
    Route::post('/orders/{idOrRef}/notes', [OrderController::class, 'addNote'])->middleware('permission:orders.read');
    Route::post('/orders/{idOrRef}/deliver', [OrderController::class, 'deliver'])->middleware('permission:orders.deliver');
    Route::post('/orders/{idOrRef}/lock', [OrderController::class, 'lock'])->middleware('permission:orders.lock');
    Route::post('/orders/{idOrRef}/unlock', [OrderController::class, 'unlock'])->middleware('permission:orders.lock');

    Route::post('/orders/{idOrRef}/invoice', [InvoiceController::class, 'createFromOrder'])->middleware('permission:invoices.write');
    Route::post('/bills', [InvoiceController::class, 'createBill'])->middleware('permission:accounting.write');
    Route::post('/invoices/{id}/post', [InvoiceController::class, 'post'])->middleware('permission:invoices.write');
    Route::post('/invoices/{id}/send', [InvoiceController::class, 'send'])->middleware('permission:invoices.write');
    Route::post('/invoices/{id}/pay', [InvoiceController::class, 'pay'])->middleware('permission:invoices.write');
    Route::post('/invoices/{id}/credit-note', [InvoiceController::class, 'createCreditNote'])->middleware('permission:invoices.write');
    Route::get('/payments', [InvoiceController::class, 'payments'])->middleware('permission:accounting.read');
    Route::post('/invoices/{id}/payments', [InvoiceController::class, 'registerPayment'])->middleware('permission:invoices.write');

    // Accounting, Sales Teams & Mail Template Dependencies
    Route::get('/sales-teams', [AccountingConfigController::class, 'listSalesTeams'])->middleware('permission:orders.read');
    Route::post('/sales-teams', [AccountingConfigController::class, 'storeSalesTeam'])->middleware('permission:orders.write');
    Route::get('/taxes', [AccountingConfigController::class, 'listTaxes'])->middleware('permission:orders.read');
    Route::post('/taxes', [AccountingConfigController::class, 'storeTax'])->middleware('permission:accounting.write');
    Route::get('/payment-terms', [AccountingConfigController::class, 'listPaymentTerms'])->middleware('permission:orders.read');
    Route::post('/payment-terms', [AccountingConfigController::class, 'storePaymentTerm'])->middleware('permission:accounting.write');
    Route::get('/journals', [AccountingConfigController::class, 'listJournals'])->middleware('permission:accounting.read');
    Route::post('/journals', [AccountingConfigController::class, 'storeJournal'])->middleware('permission:accounting.write');
    Route::get('/currencies', [AccountingConfigController::class, 'listCurrencies'])->middleware('permission:orders.read');
    Route::post('/currencies', [AccountingConfigController::class, 'storeCurrency'])->middleware('permission:accounting.write');
    Route::get('/fiscal-positions', [AccountingConfigController::class, 'listFiscalPositions'])->middleware('permission:orders.read');
    Route::post('/fiscal-positions', [AccountingConfigController::class, 'storeFiscalPosition'])->middleware('permission:accounting.write');
    Route::get('/mail-templates', [AccountingConfigController::class, 'listMailTemplates'])->middleware('permission:orders.read');
    Route::post('/mail-templates', [AccountingConfigController::class, 'storeMailTemplate'])->middleware('permission:settings.manage');

    Route::get('/quotation-templates', [QuotationTemplateController::class, 'index'])->middleware('permission:orders.read');
    Route::post('/quotation-templates', [QuotationTemplateController::class, 'store'])->middleware('permission:orders.write');
    Route::delete('/quotation-templates/{id}', [QuotationTemplateController::class, 'destroy'])->middleware('permission:orders.write');

    Route::get('/activities', [ActivityController::class, 'index'])->middleware('permission:orders.read|crm.read');
    Route::post('/activities', [ActivityController::class, 'store'])->middleware('permission:orders.write|crm.write');
    Route::patch('/activities/{id}/complete', [ActivityController::class, 'complete'])->middleware('permission:orders.write|crm.write');

    // CRM Pipeline, Leads, Forecast, Reporting & Configuration
    Route::prefix('crm')->group(function (): void {
        Route::get('/meta', [CrmController::class, 'meta'])->middleware('permission:crm.read');
        Route::get('/leads', [CrmController::class, 'index'])->middleware('permission:crm.read');
        Route::get('/leads/{id}', [CrmController::class, 'show'])->whereNumber('id')->middleware('permission:crm.read');
        Route::get('/leads/{id}/duplicates', [CrmController::class, 'duplicates'])->whereNumber('id')->middleware('permission:crm.read');
        Route::get('/analytics', [CrmController::class, 'analytics'])->middleware('permission:crm.read');

        Route::post('/leads', [CrmController::class, 'store'])->middleware('permission:crm.write');
        Route::patch('/leads/{id}', [CrmController::class, 'update'])->whereNumber('id')->middleware('permission:crm.write');
        Route::delete('/leads/{id}', [CrmController::class, 'destroy'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/stage', [CrmController::class, 'moveStage'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/won', [CrmController::class, 'markWon'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/lost', [CrmController::class, 'markLost'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/restore', [CrmController::class, 'restore'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/convert', [CrmController::class, 'convert'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/merge', [CrmController::class, 'merge'])->middleware('permission:crm.write');
        Route::post('/leads/{id}/quotations', [CrmController::class, 'createQuotation'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/activity-plan', [CrmController::class, 'launchActivityPlan'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/notes', [CrmController::class, 'addNote'])->whereNumber('id')->middleware('permission:crm.write');
        Route::post('/leads/{id}/recompute-probability', [CrmController::class, 'recomputeProbability'])->whereNumber('id')->middleware('permission:crm.write');

        Route::get('/stages', [CrmConfigController::class, 'listStages'])->middleware('permission:crm.read');
        Route::post('/stages', [CrmConfigController::class, 'storeStage'])->middleware('permission:crm.manage');
        Route::patch('/stages/{id}', [CrmConfigController::class, 'updateStage'])->whereNumber('id')->middleware('permission:crm.manage');
        Route::delete('/stages/{id}', [CrmConfigController::class, 'deleteStage'])->whereNumber('id')->middleware('permission:crm.manage');

        Route::get('/lost-reasons', [CrmConfigController::class, 'listLostReasons'])->middleware('permission:crm.read');
        Route::post('/lost-reasons', [CrmConfigController::class, 'storeLostReason'])->middleware('permission:crm.manage');
        Route::patch('/lost-reasons/{id}', [CrmConfigController::class, 'updateLostReason'])->whereNumber('id')->middleware('permission:crm.manage');
        Route::delete('/lost-reasons/{id}', [CrmConfigController::class, 'deleteLostReason'])->whereNumber('id')->middleware('permission:crm.manage');

        Route::get('/recurring-plans', [CrmConfigController::class, 'listRecurringPlans'])->middleware('permission:crm.read');
        Route::post('/recurring-plans', [CrmConfigController::class, 'storeRecurringPlan'])->middleware('permission:crm.manage');
        Route::patch('/recurring-plans/{id}', [CrmConfigController::class, 'updateRecurringPlan'])->whereNumber('id')->middleware('permission:crm.manage');
        Route::delete('/recurring-plans/{id}', [CrmConfigController::class, 'deleteRecurringPlan'])->whereNumber('id')->middleware('permission:crm.manage');

        Route::get('/tags', [CrmConfigController::class, 'listTags'])->middleware('permission:crm.read');
        Route::post('/tags', [CrmConfigController::class, 'storeTag'])->middleware('permission:crm.manage');
        Route::delete('/tags/{id}', [CrmConfigController::class, 'deleteTag'])->whereNumber('id')->middleware('permission:crm.manage');

        Route::get('/activity-plans', [CrmConfigController::class, 'listActivityPlans'])->middleware('permission:crm.read');
        Route::post('/activity-plans', [CrmConfigController::class, 'storeActivityPlan'])->middleware('permission:crm.manage');

        Route::patch('/teams/{id}', [CrmConfigController::class, 'updateTeam'])->whereNumber('id')->middleware('permission:crm.manage');
        Route::post('/teams/{id}/assign-leads', [CrmController::class, 'assignTeamLeads'])->whereNumber('id')->middleware('permission:crm.manage');
        Route::patch('/settings', [CrmConfigController::class, 'updateSettings'])->middleware('permission:crm.manage');
    });

    Route::middleware('permission:contacts.read|orders.read')->group(function (): void {
        Route::get('/partners', [PartnerController::class, 'index']);
        Route::get('/partners/{id}', [PartnerController::class, 'show'])->whereNumber('id');
        Route::post('/partners', [PartnerController::class, 'store'])->middleware('permission:contacts.write|orders.write');
        Route::patch('/partners/{id}', [PartnerController::class, 'update'])->middleware('permission:contacts.write|orders.write');
        Route::delete('/partners/{id}', [PartnerController::class, 'destroy'])->middleware('permission:contacts.write|orders.write');
        Route::post('/partners/link-telegram', [PartnerController::class, 'linkTelegram']);
    });

    Route::get('/notifications', [NotificationController::class, 'index'])->middleware('permission:orders.read');
    Route::get('/audit-logs', [AuditLogController::class, 'index'])->middleware('permission:audit.read');

    // User & RBAC Management
    Route::get('/users', [UserManagementController::class, 'index'])->middleware('permission:users.read');
    Route::post('/users', [UserManagementController::class, 'store'])->middleware('permission:users.manage');
    Route::patch('/users/{id}', [UserManagementController::class, 'update'])->middleware('permission:users.manage');
    Route::delete('/users/{id}', [UserManagementController::class, 'destroy'])->middleware('permission:users.manage');

    Route::get('/permissions', [RoleManagementController::class, 'permissions'])->middleware('permission:users.read');
    Route::get('/roles', [RoleManagementController::class, 'index'])->middleware('permission:users.read');
    Route::post('/roles', [RoleManagementController::class, 'store'])->middleware('permission:roles.manage');
    Route::patch('/roles/{id}', [RoleManagementController::class, 'update'])->middleware('permission:roles.manage');
    Route::delete('/roles/{id}', [RoleManagementController::class, 'destroy'])->middleware('permission:roles.manage');
    Route::post('/roles/{id}/members', [RoleManagementController::class, 'addMember'])->middleware('permission:roles.manage');
    Route::delete('/roles/{id}/members/{userId}', [RoleManagementController::class, 'removeMember'])->middleware('permission:roles.manage');

    Route::get('/staff/invitations', [StaffInvitationController::class, 'index'])->middleware('permission:users.read');
    Route::post('/staff/invitations', [StaffInvitationController::class, 'store'])->middleware('permission:users.manage');
    Route::delete('/staff/invitations/{id}', [StaffInvitationController::class, 'revoke'])->middleware('permission:users.manage');

    // Super Admin Onboarding, Platform Settings & Scheduled Automation
    Route::get('/onboarding/status', [OnboardingController::class, 'status'])->middleware('permission:catalog.read');
    Route::post('/onboarding/complete', [OnboardingController::class, 'complete'])->middleware('permission:onboarding.manage');

    Route::get('/settings', [SettingsController::class, 'show'])->middleware('permission:settings.manage');
    Route::patch('/settings', [SettingsController::class, 'update'])->middleware('permission:settings.manage');
    Route::post('/settings/test-email', [SettingsController::class, 'sendTestEmail'])->middleware('permission:settings.manage');
    Route::get('/settings/redis-stats', [SettingsController::class, 'redisStats'])->middleware('permission:settings.manage');

    Route::get('/scheduled-jobs', [ScheduledJobController::class, 'index'])->middleware('permission:settings.manage');
    Route::post('/scheduled-jobs/{code}/run', [ScheduledJobController::class, 'run'])->middleware('permission:settings.manage');
});
