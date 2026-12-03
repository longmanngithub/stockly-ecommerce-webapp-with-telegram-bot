<?php

namespace App\Services;

use App\Exceptions\InventoryServiceException;
use App\Exceptions\OutOfStockException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

final class InventoryClient
{
    private function client(?string $requestId = null, ?string $idempotencyKey = null): PendingRequest
    {
        $headers = [];
        if ($requestId) {
            $headers['X-Request-ID'] = $requestId;
        }
        if ($idempotencyKey) {
            $headers['Idempotency-Key'] = $idempotencyKey;
        }
        $internalSecret = trim((string) config('services.internal_secret', ''));
        if ($internalSecret !== '') {
            $headers['X-Internal-Secret'] = $internalSecret;
        }

        return Http::baseUrl((string) config('services.inventory.url'))
            ->withHeaders($headers)
            ->timeout(3)
            ->retry(
                3,
                200,
                when: fn (\Throwable $e): bool => $e instanceof ConnectionException,
                throw: false
            );
    }

    public function markPurchaseOrderBilled(int $poId, ?string $requestId = null): void
    {
        try {
            $this->client($requestId)->post("/api/v1/purchase-orders/{$poId}/mark-billed", []);
        } catch (\Throwable) {
            // Non-blocking billing notification
        }
    }

    /**
     * Fetch product metadata & pricing from Go Inventory.
     * Returns null safely if mocked empty in unit tests.
     */
    public function getProduct(string $sku, ?string $requestId = null): ?array
    {
        try {
            $res = $this->client($requestId)->get("/products/{$sku}");
            if ($res->successful()) {
                $json = $res->json();
                return is_array($json) ? $json : null;
            }
        } catch (\Throwable) {
            return null;
        }

        return null;
    }

    public function getPrice(string $sku, float $qty = 1, int $pricelistId = 1, ?string $requestId = null): ?array
    {
        try {
            $res = $this->client($requestId)->get("/api/v1/products/{$sku}/price", [
                'qty' => $qty,
                'pricelist_id' => $pricelistId,
            ]);
            if ($res->successful()) {
                $json = $res->json();
                return is_array($json) ? $json : null;
            }
        } catch (\Throwable) {
            return null;
        }

        return null;
    }

    /**
     * Lab 2 single-SKU reserve endpoint (`POST /products/{sku}/reserve`).
     * Never retries a 409 Conflict — throws OutOfStockException immediately.
     */
    public function reserve(string $sku, int $qty, string $origin = '', ?string $requestId = null, ?string $idempotencyKey = null): array
    {
        $res = $this->client($requestId, $idempotencyKey)
            ->post("/products/{$sku}/reserve", [
                'qty' => $qty,
                'origin' => $origin,
            ]);

        if ($res->status() === 409) {
            throw new OutOfStockException($sku);
        }

        if ($res->status() === 404) {
            throw new InventoryServiceException("SKU {$sku} was not found in Inventory.");
        }

        $res->throw();

        return $res->json() ?? [];
    }

    /**
     * Multi-line reservation (`POST /api/v1/stock/reservations`).
     */
    public function reserveBatch(string $origin, array $lines, ?string $requestId = null, ?string $idempotencyKey = null): array
    {
        if (count($lines) === 1) {
            return $this->reserve(
                $lines[0]['sku'],
                (int) $lines[0]['qty'],
                $origin,
                $requestId,
                $idempotencyKey
            );
        }

        $res = $this->client($requestId, $idempotencyKey)
            ->post('/api/v1/stock/reservations', [
                'origin' => $origin,
                'lines' => $lines,
            ]);

        if ($res->status() === 409) {
            throw new OutOfStockException($lines[0]['sku'] ?? 'MULTI');
        }

        $res->throw();

        return $res->json() ?? [];
    }

    public function releaseByOrigin(string $origin, array $fallbackLines = [], ?string $requestId = null): void
    {
        $res = $this->client($requestId)
            ->post("/api/v1/stock/reservations/{$origin}/release");

        if ($res->status() === 404 && !empty($fallbackLines)) {
            foreach ($fallbackLines as $line) {
                $this->client($requestId)->post("/products/{$line['sku']}/release", [
                    'qty' => (int) $line['qty'],
                    'origin' => $origin,
                ]);
            }
            return;
        }

        if ($res->status() >= 500) {
            $res->throw();
        }
    }

    public function validatePicking(int $pickingId, ?string $requestId = null): array
    {
        $res = $this->client($requestId)
            ->post("/api/v1/stock/pickings/{$pickingId}/validate");

        $res->throw();

        return $res->json() ?? [];
    }
}
