<?php

namespace App\Http\Controllers;

use App\Enums\OrderStatus;
use App\Jobs\ProcessPaymentWebhookJob;
use App\Models\PaymentTransaction;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\CutLuyApiException;
use App\Services\CutLuyPaymentService;
use App\Services\OrderService;
use App\Services\RedisStore;
use App\Services\StripePaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

final class PaymentController extends Controller
{
    public function createStripeCheckout(Request $request, StripePaymentService $stripe): JsonResponse
    {
        $data = $request->validate([
            'order_ref' => ['required', 'string'],
        ]);

        $order = $this->findAuthorizedOrder($data['order_ref'], $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }
        if ($order->payment_state === 'paid') {
            return response()->json(['error' => 'already_paid', 'message' => 'This order is already paid.'], 422);
        }

        $frontendBase = rtrim((string) config('app.frontend_url', 'http://localhost:3000'), '/');
        $successUrl = "{$frontendBase}/shop?payment=stripe&order=" . urlencode($order->name) . "&session_id={CHECKOUT_SESSION_ID}";
        $cancelUrl = "{$frontendBase}/shop?payment=cancelled&order=" . urlencode($order->name);
        $idempotencyKey = "stripe_{$order->name}_" . substr(sha1((string) $order->updated_at . $order->amount_total), 0, 12);

        $existing = PaymentTransaction::where('idempotency_key', $idempotencyKey)->first();
        if ($existing && $existing->checkout_url) {
            return response()->json([
                'payment_id' => $existing->provider_payment_id,
                'status' => $existing->status,
                'checkout_url' => $existing->checkout_url,
                'order_name' => $order->name,
                'amount' => $existing->amount,
                'currency' => $existing->currency,
            ]);
        }

        $session = $stripe->createCheckoutSession($order, $successUrl, $cancelUrl, $idempotencyKey);

        $tx = PaymentTransaction::updateOrCreate(
            ['idempotency_key' => $idempotencyKey],
            [
                'sale_order_id' => $order->id,
                'provider' => 'stripe',
                'provider_payment_id' => $session['id'],
                'status' => $session['status'],
                'amount' => $order->amount_total,
                'currency' => 'USD',
                'checkout_url' => $session['checkout_url'],
                'metadata' => ['order_name' => $order->name],
            ]
        );

        $order->payment_state = 'pending';
        $order->save();

        return response()->json([
            'payment_id' => $tx->provider_payment_id,
            'status' => $tx->status,
            'checkout_url' => $tx->checkout_url,
            'order_name' => $order->name,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
        ], 201);
    }

    public function verifyStripeSession(Request $request, StripePaymentService $stripe, OrderService $orderService): JsonResponse
    {
        $data = $request->validate([
            'session_id' => ['required', 'string', 'max:160'],
            'order_ref' => ['nullable', 'string'],
        ]);

        $tx = PaymentTransaction::where('provider', 'stripe')
            ->where('provider_payment_id', $data['session_id'])
            ->first();

        $orderRef = $data['order_ref'] ?? ($tx?->saleOrder?->name);
        if (!$orderRef) {
            return response()->json(['error' => 'not_found', 'message' => 'Payment session not found.'], 404);
        }

        $order = $this->findAuthorizedOrder($orderRef, $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }

        $session = $stripe->retrieveSession($data['session_id']);
        $paid = $session->payment_status === 'paid';

        if ($paid && $tx) {
            $lockKey = "stockly:lock:order_pay:{$order->id}";
            $lockToken = RedisStore::acquireLock($lockKey, 15000);
            try {
                DB::transaction(function () use ($tx, $orderService): void {
                    $locked = PaymentTransaction::lockForUpdate()->find($tx->id);
                    if ($locked) {
                        ProcessPaymentWebhookJob::fulfillTransaction($locked, $orderService);
                    }
                });
                $order->refresh();
            } finally {
                RedisStore::releaseLock($lockKey, $lockToken);
            }
        }

        return response()->json([
            'order_name' => $order->name,
            'order_state' => $order->state->value,
            'payment_state' => $order->payment_state,
            'provider' => 'stripe',
            'status' => $paid ? 'paid' : ($session->status ?? 'pending'),
            'paid' => $order->payment_state === 'paid',
        ]);
    }

    public function createStripeIntent(Request $request, StripePaymentService $stripe): JsonResponse
    {
        $data = $request->validate([
            'order_ref' => ['required', 'string'],
        ]);

        $order = $this->findAuthorizedOrder($data['order_ref'], $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }
        if ($order->payment_state === 'paid') {
            return response()->json(['error' => 'already_paid', 'message' => 'This order is already paid.'], 422);
        }

        // Reuse an active pending PaymentIntent for this order when possible so modal retries remain idempotent
        $latestIntentTx = PaymentTransaction::where('sale_order_id', $order->id)
            ->where('provider', 'stripe')
            ->where('provider_payment_id', 'like', 'pi_%')
            ->latest('id')
            ->first();

        if (
            $latestIntentTx &&
            !in_array($latestIntentTx->status, ['paid', 'expired', 'failed'], true) &&
            !empty($latestIntentTx->metadata['client_secret'])
        ) {
            return response()->json([
                'payment_id' => $latestIntentTx->provider_payment_id,
                'client_secret' => $latestIntentTx->metadata['client_secret'],
                'publishable_key' => $stripe->publishableKey(),
                'status' => $latestIntentTx->status,
                'order_name' => $order->name,
                'amount' => $latestIntentTx->amount,
                'currency' => $latestIntentTx->currency,
            ]);
        }

        $attemptCount = PaymentTransaction::where('sale_order_id', $order->id)
            ->where('provider', 'stripe')
            ->count();
        $idempotencyKey = "stripe_pi_{$order->name}_" . substr(sha1((string) $order->updated_at . $order->amount_total), 0, 10) . "_{$attemptCount}";

        $intent = $stripe->createPaymentIntent($order, $idempotencyKey);

        $tx = PaymentTransaction::updateOrCreate(
            ['idempotency_key' => $idempotencyKey],
            [
                'sale_order_id' => $order->id,
                'provider' => 'stripe',
                'provider_payment_id' => $intent['id'],
                'status' => $intent['status'],
                'amount' => $order->amount_total,
                'currency' => 'USD',
                'metadata' => [
                    'order_name' => $order->name,
                    'client_secret' => $intent['client_secret'],
                ],
            ]
        );

        $order->payment_state = 'pending';
        $order->save();

        return response()->json([
            'payment_id' => $tx->provider_payment_id,
            'client_secret' => $intent['client_secret'],
            'publishable_key' => $intent['publishable_key'],
            'status' => $tx->status,
            'order_name' => $order->name,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
        ], 201);
    }

    public function verifyStripeIntent(Request $request, StripePaymentService $stripe, OrderService $orderService): JsonResponse
    {
        $data = $request->validate([
            'payment_intent_id' => ['required', 'string', 'max:160'],
            'order_ref' => ['nullable', 'string'],
        ]);

        $tx = PaymentTransaction::where('provider', 'stripe')
            ->where('provider_payment_id', $data['payment_intent_id'])
            ->first();

        $orderRef = $data['order_ref'] ?? ($tx?->saleOrder?->name);
        if (!$orderRef) {
            return response()->json(['error' => 'not_found', 'message' => 'Payment intent not found.'], 404);
        }

        $order = $this->findAuthorizedOrder($orderRef, $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }

        $intent = $stripe->retrievePaymentIntent($data['payment_intent_id']);
        $paid = $intent->status === 'succeeded';

        if ($paid && $tx) {
            $lockKey = "stockly:lock:order_pay:{$order->id}";
            $lockToken = RedisStore::acquireLock($lockKey, 15000);
            try {
                DB::transaction(function () use ($tx, $orderService): void {
                    $locked = PaymentTransaction::lockForUpdate()->find($tx->id);
                    if ($locked) {
                        ProcessPaymentWebhookJob::fulfillTransaction($locked, $orderService);
                    }
                });
                $order->refresh();
            } finally {
                RedisStore::releaseLock($lockKey, $lockToken);
            }
        } elseif ($intent->status === 'canceled' && $tx && $tx->status !== 'paid') {
            $tx->status = 'failed';
            $tx->save();
            if ($order->payment_state !== 'paid') {
                $order->payment_state = 'failed';
                $order->save();
            }
        }

        return response()->json([
            'order_name' => $order->name,
            'order_state' => $order->state->value,
            'payment_state' => $order->payment_state,
            'provider' => 'stripe',
            'status' => $paid ? 'paid' : ($intent->status ?? 'pending'),
            'paid' => $order->payment_state === 'paid',
        ]);
    }

    public function createCutLuyPayment(Request $request, CutLuyPaymentService $cutluy): JsonResponse
    {
        $data = $request->validate([
            'order_ref' => ['required', 'string'],
        ]);

        $order = $this->findAuthorizedOrder($data['order_ref'], $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }
        if ($order->payment_state === 'paid') {
            return response()->json(['error' => 'already_paid', 'message' => 'This order is already paid.'], 422);
        }

        $latestCutLuy = PaymentTransaction::where('sale_order_id', $order->id)
            ->where('provider', 'cutluy')
            ->latest('id')
            ->first();
        if ($latestCutLuy && !in_array($latestCutLuy->status, ['paid', 'expired', 'failed'], true)) {
            return response()->json([
                'payment_id' => $latestCutLuy->provider_payment_id,
                'status' => $latestCutLuy->status,
                'amount' => $latestCutLuy->amount,
                'currency' => 'USD',
                'checkout_url' => $latestCutLuy->checkout_url,
                'qr_string' => $latestCutLuy->qr_string,
                'order_name' => $order->name,
            ]);
        }

        $attemptCount = PaymentTransaction::where('sale_order_id', $order->id)
            ->where('provider', 'cutluy')
            ->count();
        $idempotencyKey = "cutluy_{$order->name}_" . substr(sha1((string) $order->updated_at . $order->amount_total), 0, 10) . "_{$attemptCount}";

        try {
            $res = $cutluy->createPayment(
                (float) $order->amount_total,
                $order->name,
                [
                    'order_id' => $order->id,
                    'order_name' => $order->name,
                    'source' => 'stockly',
                ],
                $idempotencyKey
            );
        } catch (CutLuyApiException $e) {
            $headers = $e->retryAfter ? ['Retry-After' => (string) $e->retryAfter] : [];
            return response()->json([
                'error' => $e->errorCode,
                'message' => $e->getMessage(),
                'retry_after' => $e->retryAfter,
            ], $e->httpStatus, $headers);
        }

        $tx = PaymentTransaction::updateOrCreate(
            ['idempotency_key' => $idempotencyKey],
            [
                'sale_order_id' => $order->id,
                'provider' => 'cutluy',
                'provider_payment_id' => (string) ($res['id'] ?? ''),
                'status' => (string) ($res['status'] ?? 'pending'),
                'amount' => (float) ($res['amount'] ?? $order->amount_total),
                'currency' => 'USD',
                'checkout_url' => $res['checkout_url'] ?? null,
                'qr_string' => $res['qr_string'] ?? null,
                'metadata' => $res,
            ]
        );

        $order->payment_state = 'pending';
        $order->save();

        return response()->json([
            'payment_id' => $tx->provider_payment_id,
            'status' => $tx->status,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
            'checkout_url' => $tx->checkout_url,
            'qr_string' => $tx->qr_string,
            'order_name' => $order->name,
        ], 201);
    }

    public function cutLuyUsage(CutLuyPaymentService $cutluy): JsonResponse
    {
        try {
            return response()->json($cutluy->getUsage());
        } catch (CutLuyApiException $e) {
            $headers = $e->retryAfter ? ['Retry-After' => (string) $e->retryAfter] : [];
            return response()->json([
                'error' => $e->errorCode,
                'message' => $e->getMessage(),
                'retry_after' => $e->retryAfter,
            ], $e->httpStatus, $headers);
        }
    }

    public function paymentStatus(string $orderRef, Request $request, CutLuyPaymentService $cutluy, OrderService $orderService): JsonResponse
    {
        $order = $this->findAuthorizedOrder($orderRef, $request);
        if (!$order) {
            return response()->json(['error' => 'forbidden'], 403);
        }

        $tx = PaymentTransaction::where('sale_order_id', $order->id)->latest('id')->first();
        if (!$tx) {
            return response()->json([
                'order_name' => $order->name,
                'order_state' => $order->state->value,
                'payment_state' => $order->payment_state ?? 'unpaid',
                'provider' => null,
                'status' => $order->payment_state ?? 'unpaid',
                'paid' => $order->payment_state === 'paid',
            ]);
        }

        // Optional manual refresh backed by a 5-second cache lock to respect CutLuy rate limits
        if (
            $request->boolean('refresh') &&
            $tx->provider === 'cutluy' &&
            $tx->provider_payment_id &&
            $tx->status !== 'paid' &&
            Cache::add("cutluy_refresh:{$tx->id}", 1, 5)
        ) {
            try {
                $remote = $cutluy->getPayment($tx->provider_payment_id);
                $remoteStatus = strtolower((string) ($remote['status'] ?? $tx->status));
                if ($remoteStatus === 'paid') {
                    $lockKey = "stockly:lock:order_pay:{$order->id}";
                    $lockToken = RedisStore::acquireLock($lockKey, 15000);
                    try {
                        DB::transaction(function () use ($tx, $orderService): void {
                            $locked = PaymentTransaction::lockForUpdate()->find($tx->id);
                            if ($locked) {
                                ProcessPaymentWebhookJob::fulfillTransaction($locked, $orderService);
                            }
                        });
                        $order->refresh();
                        $tx->refresh();
                    } finally {
                        RedisStore::releaseLock($lockKey, $lockToken);
                    }
                } elseif (in_array($remoteStatus, ['scanned', 'expired', 'failed'], true)) {
                    // Never fulfil order on `scanned`
                    $prevStatus = $tx->status;
                    $tx->status = $remoteStatus;
                    $tx->save();
                    if ($remoteStatus !== 'scanned' && $order->payment_state !== 'paid') {
                        $order->payment_state = $remoteStatus;
                        $order->save();
                    }
                    if ($prevStatus !== $remoteStatus) {
                        RedisStore::publishEvent('payment.updated', [
                            'order_name' => $order->name,
                            'partner_id' => $order->partner_id,
                            'provider' => $tx->provider,
                            'status' => $remoteStatus,
                            'paid' => false,
                        ]);
                    }
                }
            } catch (CutLuyApiException $e) {
                if ($e->httpStatus === 429) {
                    return response()->json([
                        'error' => 'rate_limited',
                        'message' => $e->getMessage(),
                        'retry_after' => $e->retryAfter,
                    ], 429, $e->retryAfter ? ['Retry-After' => (string) $e->retryAfter] : []);
                }
            }
        }

        return response()->json([
            'order_name' => $order->name,
            'order_state' => $order->state->value,
            'payment_state' => $order->payment_state,
            'provider' => $tx->provider,
            'payment_id' => $tx->provider_payment_id,
            'status' => $tx->status,
            'checkout_url' => $tx->checkout_url,
            'qr_string' => $tx->qr_string,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
            'paid_at' => $tx->paid_at?->toIso8601String(),
            'paid' => $order->payment_state === 'paid',
        ]);
    }

    /**
     * CutLuy Webhook Receiver: verifies `${t}.${rawBody}` HMAC-SHA256 before JSON parsing,
     * returns 200 quickly, and dispatches ProcessPaymentWebhookJob asynchronously.
     */
    public function cutLuyWebhook(Request $request, CutLuyPaymentService $cutluy): JsonResponse
    {
        $rawBody = $request->getContent();
        $signature = $request->header('X-CutLuy-Signature');

        if (!$cutluy->verifyWebhookSignature($rawBody, $signature)) {
            return response()->json(['error' => 'invalid_signature', 'message' => 'Invalid or stale CutLuy webhook signature.'], 401);
        }

        $decoded = json_decode($rawBody, true);
        if (!is_array($decoded)) {
            return response()->json(['error' => 'invalid_payload'], 400);
        }

        $eventType = (string) ($request->header('X-CutLuy-Event') ?: ($decoded['event'] ?? ''));
        $paymentData = is_array($decoded['data'] ?? null) ? $decoded['data'] : $decoded;
        $paymentId = isset($paymentData['id']) ? (string) $paymentData['id'] : null;
        $referenceId = isset($paymentData['reference_id']) ? (string) $paymentData['reference_id'] : null;
        $eventId = (string) ($decoded['event_id'] ?? ($paymentId ? "{$paymentId}:{$eventType}" : hash('sha256', $rawBody)));

        ProcessPaymentWebhookJob::dispatch(
            'cutluy',
            $eventId,
            $eventType,
            $paymentId,
            $referenceId,
            $paymentData
        );

        return response()->json(['received' => true]);
    }

    /**
     * Stripe Sandbox Webhook Receiver: verifies Stripe-Signature over raw body,
     * returns 200 immediately, and dispatches ProcessPaymentWebhookJob.
     */
    public function stripeWebhook(Request $request, StripePaymentService $stripe): JsonResponse
    {
        $rawBody = $request->getContent();
        $sig = (string) ($request->header('Stripe-Signature') ?? '');

        try {
            $event = $stripe->constructWebhookEvent($rawBody, $sig);
        } catch (\Throwable $e) {
            return response()->json(['error' => 'invalid_signature', 'message' => $e->getMessage()], 400);
        }

        $obj = $event->data->object ?? null;
        $sessionId = isset($obj->id) ? (string) $obj->id : null;
        $orderRef = isset($obj->metadata['order_name']) ? (string) $obj->metadata['order_name'] : null;
        $paymentStatus = isset($obj->payment_status)
            ? (string) $obj->payment_status
            : (isset($obj->status) && $obj->status === 'succeeded' ? 'paid' : 'paid');

        ProcessPaymentWebhookJob::dispatch(
            'stripe',
            (string) $event->id,
            (string) $event->type,
            $sessionId,
            $orderRef,
            ['payment_status' => $paymentStatus]
        );

        return response()->json(['received' => true]);
    }

    private function findAuthorizedOrder(string $idOrRef, Request $request): ?SaleOrder
    {
        $order = ctype_digit($idOrRef)
            ? SaleOrder::with('partner')->find((int) $idOrRef)
            : SaleOrder::with('partner')->where('name', $idOrRef)->first();

        if (!$order) {
            return null;
        }

        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if ($user && !$user->isStaff()) {
            if (!$user->partner_id || (int) $order->partner_id !== (int) $user->partner_id) {
                return null;
            }
        } elseif ($request->attributes->get('is_internal_service') === true) {
            $reqChatId = trim((string) ($request->input('telegram_chat_id') ?? $request->query('telegram_chat_id', '')));
            if ($reqChatId !== '') {
                $orderChatId = trim((string) ($order->partner?->telegram_chat_id ?? ''));
                if ($orderChatId === '' || $orderChatId !== $reqChatId) {
                    return null;
                }
            }
        }

        return $order;
    }
}
