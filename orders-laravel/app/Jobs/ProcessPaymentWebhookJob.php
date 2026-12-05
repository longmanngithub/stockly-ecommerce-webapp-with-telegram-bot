<?php

namespace App\Jobs;

use App\Enums\OrderStatus;
use App\Models\MailMessage;
use App\Models\PaymentTransaction;
use App\Models\SaleOrder;
use App\Models\WebhookEvent;
use App\Services\AuditLogger;
use App\Services\OrderService;
use App\Services\RedisStore;
use App\Services\SmtpMailer;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;

class ProcessPaymentWebhookJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        public readonly string $provider,
        public readonly string $eventId,
        public readonly string $eventType,
        public readonly ?string $providerPaymentId,
        public readonly ?string $orderRef = null,
        public readonly array $payload = [],
    ) {
    }

    public function handle(OrderService $orderService): void
    {
        // Idempotent deduplication by provider + event_id
        $alreadyProcessed = WebhookEvent::where('provider', $this->provider)
            ->where('event_id', $this->eventId)
            ->exists();
        if ($alreadyProcessed) {
            return;
        }

        DB::transaction(function () use ($orderService): void {
            $lockedDup = WebhookEvent::where('provider', $this->provider)
                ->where('event_id', $this->eventId)
                ->lockForUpdate()
                ->exists();
            if ($lockedDup) {
                return;
            }

            WebhookEvent::create([
                'provider' => $this->provider,
                'event_id' => $this->eventId,
                'event_type' => $this->eventType,
                'payment_id' => $this->providerPaymentId,
                'processed_at' => now(),
            ]);

            $tx = $this->findTransactionLocked();
            if (!$tx) {
                return;
            }

            if ($this->provider === 'cutluy') {
                $this->handleCutLuyEvent($tx, $orderService);
            } elseif ($this->provider === 'stripe') {
                $this->handleStripeEvent($tx, $orderService);
            }
        });
    }

    private function findTransactionLocked(): ?PaymentTransaction
    {
        if ($this->providerPaymentId) {
            $tx = PaymentTransaction::where('provider', $this->provider)
                ->where('provider_payment_id', $this->providerPaymentId)
                ->lockForUpdate()
                ->first();
            if ($tx) {
                return $tx;
            }
        }

        if ($this->orderRef) {
            $order = SaleOrder::where('name', $this->orderRef)->first();
            if ($order) {
                return PaymentTransaction::where('sale_order_id', $order->id)
                    ->where('provider', $this->provider)
                    ->latest('id')
                    ->lockForUpdate()
                    ->first();
            }
        }

        return null;
    }

    private function handleCutLuyEvent(PaymentTransaction $tx, OrderService $orderService): void
    {
        switch ($this->eventType) {
            case 'payment.scanned':
                // Scanned only means buyer opened KHQR in their banking app — NEVER fulfil order on scanned.
                if ($tx->status === 'pending') {
            $tx->status = 'scanned';
            $tx->save();
            $order = $tx->saleOrder;
            RedisStore::publishEvent('payment.updated', [
                'order_name' => $order?->name,
                'partner_id' => $order?->partner_id,
                'provider' => $tx->provider,
                'status' => 'scanned',
                'paid' => false,
            ]);
        }
        break;

            case 'payment.expired':
                if ($tx->status !== 'paid') {
                    $tx->status = 'expired';
                    $tx->save();
                    $this->markOrderUnpaidState($tx, 'expired');
                }
                break;

            case 'payment.failed':
                if ($tx->status !== 'paid') {
                    $tx->status = 'failed';
                    $tx->save();
                    $this->markOrderUnpaidState($tx, 'failed');
                }
                break;

            case 'payment.completed':
                self::fulfillTransaction($tx, $orderService);
                break;
        }
    }

    private function handleStripeEvent(PaymentTransaction $tx, OrderService $orderService): void
    {
        if (
            $this->eventType === 'checkout.session.completed' ||
            $this->eventType === 'checkout.session.async_payment_succeeded' ||
            $this->eventType === 'payment_intent.succeeded'
        ) {
            $paymentStatus = strtolower((string) ($this->payload['payment_status'] ?? ''));
            $order = $tx->saleOrder;
            $expectedCents = $order ? max(50, (int) round((float) $order->amount_total * 100)) : 0;
            $receivedCents = isset($this->payload['amount_cents']) ? (int) $this->payload['amount_cents'] : null;
            $payloadCurrency = strtolower((string) ($this->payload['currency'] ?? ''));
            $orderCurrency = strtolower((string) ($order?->currency ?? 'usd'));

            $amountOk = $receivedCents === null || $receivedCents >= $expectedCents;
            $currencyOk = $payloadCurrency === '' || $payloadCurrency === $orderCurrency;

            if (($paymentStatus === 'paid' || $paymentStatus === 'succeeded') && $amountOk && $currencyOk) {
                self::fulfillTransaction($tx, $orderService);
            }
        } elseif ($this->eventType === 'checkout.session.expired' && $tx->status !== 'paid') {
            $tx->status = 'expired';
            $tx->save();
            $this->markOrderUnpaidState($tx, 'expired');
        } elseif (
            in_array($this->eventType, ['payment_intent.payment_failed', 'payment_intent.canceled', 'checkout.session.async_payment_failed'], true) &&
            $tx->status !== 'paid'
        ) {
            $tx->status = 'failed';
            $tx->save();
            $this->markOrderUnpaidState($tx, 'failed');
        }
    }

    private function markOrderUnpaidState(PaymentTransaction $tx, string $paymentState): void
    {
        $order = $tx->saleOrder;
        if ($order && $order->payment_state !== 'paid') {
            $order->payment_state = $paymentState;
            $order->save();
        }
        if ($order) {
            RedisStore::publishEvent('payment.updated', [
                'order_name' => $order->name,
                'partner_id' => $order->partner_id,
                'provider' => $tx->provider,
                'status' => $paymentState,
                'paid' => false,
            ]);
        }
    }

    public static function fulfillTransaction(PaymentTransaction $tx, OrderService $orderService): void
    {
        $lockKey = "stockly:lock:order_pay:{$tx->sale_order_id}";
        $lockToken = RedisStore::acquireLock($lockKey, 15000);
        try {
            $alreadyFulfilled = false;
            /** @var SaleOrder|null $order */
            $order = null;

            DB::transaction(function () use ($tx, &$alreadyFulfilled, &$order): void {
                $lockedTx = PaymentTransaction::lockForUpdate()->find($tx->id);
                if (!$lockedTx) {
                    return;
                }
                $order = SaleOrder::with('partner')->lockForUpdate()->find($lockedTx->sale_order_id);
                if (!$order) {
                    return;
                }

                if ($lockedTx->status === 'paid' && $order->payment_state === 'paid' && $order->state->isConfirmed()) {
                    $alreadyFulfilled = true;
                    return;
                }

                if ($lockedTx->status !== 'paid') {
                    $lockedTx->status = 'paid';
                    $lockedTx->paid_at = now();
                    $lockedTx->save();
                }

                if ($order->payment_state !== 'paid') {
                    $order->payment_state = 'paid';
                    $order->save();
                }

                MailMessage::firstOrCreate(
                    [
                        'model' => 'sale.order',
                        'res_id' => $order->id,
                        'channel' => 'chatter',
                        'subject' => "Payment received for {$order->name}",
                    ],
                    [
                        'recipient' => $order->partner?->email,
                        'body' => ucfirst($lockedTx->provider) . " payment {$lockedTx->provider_payment_id} verified ($" . number_format($lockedTx->amount, 2) . " USD).",
                        'status' => 'logged',
                    ]
                );
            });

            if (!$order || $alreadyFulfilled) {
                return;
            }

            if ($order->state === OrderStatus::Draft || $order->state === OrderStatus::Sent) {
                $orderService->confirm($order, null, skipConfirmationEmail: true);
            }

            if (!empty($order->partner?->email)) {
                $providerLabel = $tx->provider === 'cutluy' ? 'CutLuy KHQR' : 'Stripe Sandbox';
                SmtpMailer::send(
                    (string) $order->partner->email,
                    "Payment Receipt: {$order->name}",
                    "Hello " . ($order->partner?->name ?? 'Customer') . ",\n\nWe have received your payment and confirmed your order {$order->name}.\n\nMethod: {$providerLabel}\nTransaction ID: {$tx->provider_payment_id}\nAmount Paid: \$" . number_format((float) $tx->amount, 2) . " USD\n\nThank you for shopping with Stockly.",
                    'sale.order',
                    $order->id,
                );
            }

            AuditLogger::record('payment.completed', 'sale_order', $order->name, [
                'provider' => $tx->provider,
                'payment_id' => $tx->provider_payment_id,
                'amount' => $tx->amount,
            ]);

            RedisStore::publishEvent('payment.updated', [
                'order_name' => $order->name,
                'partner_id' => $order->partner_id,
                'provider' => $tx->provider,
                'status' => 'paid',
                'paid' => true,
            ]);
        } finally {
            RedisStore::releaseLock($lockKey, $lockToken);
        }
    }
}
