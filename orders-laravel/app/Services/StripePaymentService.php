<?php

namespace App\Services;

use App\Models\SaleOrder;
use Illuminate\Validation\ValidationException;
use Stripe\Checkout\Session as StripeSession;
use Stripe\Event as StripeEvent;
use Stripe\PaymentIntent as StripePaymentIntent;
use Stripe\StripeClient;
use Stripe\Webhook as StripeWebhook;

final class StripePaymentService
{
    public function publishableKey(): string
    {
        return IntegrationsClient::publicVal(
            'stripe',
            'publishable_key',
            (string) config('services.stripe.publishable_key', '')
        );
    }

    private function client(): StripeClient
    {
        if (IntegrationsClient::isDisabled('stripe')) {
            throw ValidationException::withMessages([
                'payment' => ['Stripe Sandbox is currently disabled in Super Admin → Integrations.'],
            ]);
        }
        $secret = IntegrationsClient::secret(
            'stripe',
            'secret_key',
            (string) config('services.stripe.secret_key', '')
        );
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

    public function createPaymentIntent(SaleOrder $order, string $idempotencyKey): array
    {
        $stripe = $this->client();
        $amountCents = max(50, (int) round($order->amount_total * 100));
        $order->loadMissing('partner');

        $receiptEmail = $order->partner?->email && filter_var($order->partner->email, FILTER_VALIDATE_EMAIL) && !str_ends_with($order->partner->email, '.local')
            ? $order->partner->email
            : null;

        $params = [
            'amount' => $amountCents,
            'currency' => 'usd',
            'automatic_payment_methods' => ['enabled' => true],
            'description' => "Stockly Order {$order->name}",
            'metadata' => [
                'order_name' => $order->name,
                'order_id' => (string) $order->id,
            ],
        ];
        if ($receiptEmail) {
            $params['receipt_email'] = $receiptEmail;
        }

        $intent = $stripe->paymentIntents->create($params, ['idempotency_key' => $idempotencyKey]);

        return [
            'id' => $intent->id,
            'client_secret' => $intent->client_secret,
            'publishable_key' => $this->publishableKey(),
            'status' => $intent->status === 'succeeded' ? 'paid' : 'pending',
            'amount' => $order->amount_total,
            'currency' => 'USD',
        ];
    }

    public function retrievePaymentIntent(string $paymentIntentId): StripePaymentIntent
    {
        return $this->client()->paymentIntents->retrieve($paymentIntentId, []);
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

        $custEmail = $order->partner?->email && filter_var($order->partner->email, FILTER_VALIDATE_EMAIL) && !str_ends_with($order->partner->email, '.local')
            ? $order->partner->email
            : null;

        $sessionParams = [
            'mode' => 'payment',
            'line_items' => $lineItems,
            'success_url' => $successUrl,
            'cancel_url' => $cancelUrl,
            'metadata' => [
                'order_name' => $order->name,
                'order_id' => (string) $order->id,
            ],
        ];
        if ($custEmail) {
            $sessionParams['customer_email'] = $custEmail;
        }

        $session = $stripe->checkout->sessions->create($sessionParams, ['idempotency_key' => $idempotencyKey]);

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
        $webhookSecret = IntegrationsClient::secret(
            'stripe',
            'webhook_secret',
            (string) config('services.stripe.webhook_secret', '')
        );
        if ($webhookSecret === '') {
            throw new \RuntimeException('STRIPE_WEBHOOK_SECRET is not configured.');
        }
        return StripeWebhook::constructEvent($rawBody, $signatureHeader, $webhookSecret, 300);
    }
}
