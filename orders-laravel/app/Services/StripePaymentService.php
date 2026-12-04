<?php

namespace App\Services;

use App\Models\SaleOrder;
use Illuminate\Validation\ValidationException;
use Stripe\Checkout\Session as StripeSession;
use Stripe\Event as StripeEvent;
use Stripe\StripeClient;
use Stripe\Webhook as StripeWebhook;

final class StripePaymentService
{
    private function client(): StripeClient
    {
        $secret = trim((string) config('services.stripe.secret_key', ''));
        if ($secret === '') {
            throw ValidationException::withMessages([
                'payment' => ['Stripe sandbox secret key (STRIPE_SECRET_KEY) is not configured.'],
            ]);
        }
        if (str_starts_with($secret, 'sk_live_') || str_starts_with($secret, 'rk_live_')) {
            throw ValidationException::withMessages([
                'payment' => ['Stockly permits Stripe Sandbox test keys (sk_test_...) only in demo mode. Live keys are blocked.'],
            ]);
        }
        return new StripeClient($secret);
    }

    public function createCheckoutSession(SaleOrder $order, string $successUrl, string $cancelUrl, string $idempotencyKey): array
    {
        $stripe = $this->client();
        $amountCents = max(50, (int) round($order->amount_total * 100));

        $order->loadMissing('lines', 'partner');
        $lineItems = $order->lines->map(fn ($line) => [
            'price_data' => [
                'currency' => 'usd',
                'product_data' => [
                    'name' => $line->product_name ?: $line->sku,
                    'metadata' => ['sku' => $line->sku],
                ],
                'unit_amount' => max(1, (int) round($line->price_unit * 100)),
            ],
            'quantity' => max(1, (int) round($line->product_uom_qty)),
        ])->values()->all();

        if (empty($lineItems)) {
            $lineItems = [[
                'price_data' => [
                    'currency' => 'usd',
                    'product_data' => ['name' => "Stockly Order {$order->name}"],
                    'unit_amount' => $amountCents,
                ],
                'quantity' => 1,
            ]];
        }

        $session = $stripe->checkout->sessions->create([
            'mode' => 'payment',
            'line_items' => $lineItems,
            'customer_email' => $order->partner?->email && !str_ends_with($order->partner->email, '.local')
                ? $order->partner->email
                : null,
            'success_url' => $successUrl,
            'cancel_url' => $cancelUrl,
            'metadata' => [
                'order_name' => $order->name,
                'order_id' => (string) $order->id,
            ],
        ], ['idempotency_key' => $idempotencyKey]);

        return [
            'id' => $session->id,
            'status' => $session->payment_status === 'paid' ? 'paid' : 'pending',
            'checkout_url' => $session->url,
            'amount' => $order->amount_total,
            'currency' => 'USD',
        ];
    }

    public function retrieveSession(string $sessionId): StripeSession
    {
        return $this->client()->checkout->sessions->retrieve($sessionId, []);
    }

    public function constructWebhookEvent(string $rawBody, string $signatureHeader): StripeEvent
    {
        $webhookSecret = trim((string) config('services.stripe.webhook_secret', ''));
        if ($webhookSecret === '') {
            throw new \RuntimeException('STRIPE_WEBHOOK_SECRET is not configured.');
        }
        return StripeWebhook::constructEvent($rawBody, $signatureHeader, $webhookSecret, 300);
    }
}
