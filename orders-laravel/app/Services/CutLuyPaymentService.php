<?php

namespace App\Services;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * CutLuy Cambodia USD KHQR Payment Gateway client.
 *
 * Implements all security, idempotency, rate-limit, error-code, and raw-body HMAC requirements.
 */
final class CutLuyPaymentService
{
    private function baseUrl(): string
    {
        return rtrim(
            IntegrationsClient::publicVal('cutluy', 'base_url', (string) config('services.cutluy.base_url', 'https://cutluy.com')),
            '/'
        );
    }

    private function apiKey(): string
    {
        if (IntegrationsClient::isDisabled('cutluy')) {
            throw new CutLuyApiException(503, 'cutluy_disabled', 'CutLuy KHQR is currently disabled in Super Admin → Integrations.');
        }
        $key = IntegrationsClient::secret('cutluy', 'api_key', (string) config('services.cutluy.api_key', ''));
        if ($key === '') {
            throw new CutLuyApiException(503, 'cutluy_not_configured', 'CUTLUY_API_KEY is not configured.');
        }
        return $key;
    }

    /**
     * Create a USD KHQR payment at CutLuy (POST /v1/payments).
     */
    public function createPayment(
        float $amountUsd,
        string $referenceId,
        array $metadata,
        string $idempotencyKey
    ): array {
        $normalized = round($amountUsd, 2);
        if ($normalized < 0.01) {
            throw new CutLuyApiException(422, 'invalid_amount', 'CutLuy payments require a minimum USD amount of 0.01.');
        }

        $res = Http::baseUrl($this->baseUrl())
            ->withToken($this->apiKey())
            ->acceptJson()
            ->timeout(8)
            ->post('/v1/payments', [
                'amount' => $normalized,
                'reference_id' => $referenceId,
                'metadata' => $metadata,
                'idempotency_key' => $idempotencyKey,
            ]);

        $this->guardResponse($res);
        return $res->json() ?? [];
    }

    /**
     * Read a specific CutLuy payment (GET /v1/payments/:id).
     */
    public function getPayment(string $paymentId): array
    {
        $res = Http::baseUrl($this->baseUrl())
            ->withToken($this->apiKey())
            ->acceptJson()
            ->timeout(6)
            ->get('/v1/payments/' . urlencode($paymentId));

        $this->guardResponse($res);
        return $res->json() ?? [];
    }

    /**
     * Check remaining monthly quota from CutLuy (GET /v1/usage).
     */
    public function getUsage(): array
    {
        $res = Http::baseUrl($this->baseUrl())
            ->withToken($this->apiKey())
            ->acceptJson()
            ->timeout(6)
            ->get('/v1/usage');

        $this->guardResponse($res);
        return $res->json() ?? [];
    }

    /**
     * Verifies X-CutLuy-Signature (`t=<unix>,v1=<hex hmac>`) over `${t}.${rawBody}`
     * using constant-time comparison and rejecting deliveries older than 5 minutes.
     */
    public function verifyWebhookSignature(string $rawBody, ?string $signatureHeader, ?string $secret = null): bool
    {
        $endpointSecret = trim((string) ($secret ?? IntegrationsClient::secret('cutluy', 'webhook_secret', (string) config('services.cutluy.webhook_secret', ''))));
        if ($endpointSecret === '' || !$signatureHeader) {
            return false;
        }

        $timestamp = null;
        $v1 = null;
        foreach (explode(',', $signatureHeader) as $part) {
            $segments = explode('=', trim($part), 2);
            if (count($segments) !== 2) {
                continue;
            }
            if ($segments[0] === 't') {
                $timestamp = $segments[1];
            } elseif ($segments[0] === 'v1') {
                $v1 = strtolower($segments[1]);
            }
        }

        if ($timestamp === null || $v1 === null || !ctype_digit($timestamp) || !preg_match('/^[a-f0-9]{64}$/', $v1)) {
            return false;
        }

        // Reject deliveries older than 5 minutes (or far in the future) to blunt replay attacks
        if (abs(time() - (int) $timestamp) > 300) {
            return false;
        }

        $signedPayload = "{$timestamp}.{$rawBody}";
        $expected = hash_hmac('sha256', $signedPayload, $endpointSecret);
        return hash_equals($expected, $v1);
    }

    private function guardResponse(Response $res): void
    {
        if ($res->successful()) {
            return;
        }

        $status = $res->status();
        $body = $res->json() ?? [];
        $code = (string) ($body['error'] ?? 'cutluy_error');
        $message = (string) ($body['message'] ?? "CutLuy API error (HTTP {$status}).");

        if ($status === 402 || $code === 'quota_exceeded') {
            throw new CutLuyApiException(402, 'quota_exceeded', $message ?: 'CutLuy account quota exceeded.');
        }
        if ($status === 401 || $code === 'unauthorized') {
            throw new CutLuyApiException(401, 'unauthorized', $message ?: 'Invalid CutLuy API key.');
        }
        if ($status === 403 || $code === 'account_suspended') {
            throw new CutLuyApiException(403, 'account_suspended', $message ?: 'CutLuy merchant account is suspended.');
        }
        if ($status === 429 || $code === 'rate_limited') {
            $retryAfter = (int) ($res->header('Retry-After') ?: 5);
            throw new CutLuyApiException(429, 'rate_limited', $message ?: 'CutLuy rate limit reached.', max(1, $retryAfter));
        }

        throw new CutLuyApiException($status >= 400 ? $status : 502, $code, $message);
    }
}

final class CutLuyApiException extends \RuntimeException
{
    public function __construct(
        public readonly int $httpStatus,
        public readonly string $errorCode,
        string $message,
        public readonly ?int $retryAfter = null,
    ) {
        parent::__construct($message);
    }
}
