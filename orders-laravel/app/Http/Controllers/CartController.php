<?php

namespace App\Http\Controllers;

use App\Models\AuthToken;
use App\Models\User;
use App\Services\RedisStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CartController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        [$user, $guestId] = $this->resolveActors($request);
        if (!$user && !$guestId) {
            return response()->json(['items' => [], 'ttl_seconds' => RedisStore::TTL_CART_GUEST, 'storage' => 'redis']);
        }

        $userKey = $user ? "stockly:cart:u:{$user->id}" : null;
        $guestKey = $guestId ? "stockly:cart:g:{$guestId}" : null;

        if ($userKey) {
            $userItems = $this->readItems($userKey);
            if ($guestKey) {
                $guestItems = $this->readItems($guestKey);
                if (!empty($guestItems)) {
                    $userItems = $this->mergeItems($userItems, $guestItems);
                    $this->writeItems($userKey, $userItems, RedisStore::TTL_CART_USER);
                    RedisStore::unlink($guestKey);
                }
            }
            if (!empty($userItems)) {
                // Slide TTL when actively read
                $this->writeItems($userKey, $userItems, RedisStore::TTL_CART_USER);
            }
            return response()->json([
                'items' => $userItems,
                'ttl_seconds' => RedisStore::TTL_CART_USER,
                'storage' => 'redis',
            ]);
        }

        $guestItems = $this->readItems($guestKey);
        if (!empty($guestItems)) {
            $this->writeItems($guestKey, $guestItems, RedisStore::TTL_CART_GUEST);
        }
        return response()->json([
            'items' => $guestItems,
            'ttl_seconds' => RedisStore::TTL_CART_GUEST,
            'storage' => 'redis',
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        [$user, $guestId] = $this->resolveActors($request);
        if (!$user && !$guestId) {
            return response()->json(['error' => 'cart_actor_missing', 'message' => 'Missing user session or guest cart ID.'], 400);
        }

        $data = $request->validate([
            'items' => ['present', 'array', 'max:50'],
            'items.*.sku' => ['required', 'string', 'max:64'],
            'items.*.name' => ['required', 'string', 'max:200'],
            'items.*.price' => ['required', 'numeric', 'min:0'],
            'items.*.maxQty' => ['nullable', 'integer', 'min:1', 'max:999'],
            'items.*.categoryName' => ['nullable', 'string', 'max:120'],
            'items.*.imageUrl' => ['nullable', 'string', 'max:1024'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:999'],
        ]);

        $normalized = $this->normalizeItems($data['items']);
        $key = $user ? "stockly:cart:u:{$user->id}" : "stockly:cart:g:{$guestId}";
        $ttl = $user ? RedisStore::TTL_CART_USER : RedisStore::TTL_CART_GUEST;

        if (empty($normalized)) {
            RedisStore::unlink($key);
        } else {
            $this->writeItems($key, $normalized, $ttl);
        }

        return response()->json([
            'items' => $normalized,
            'ttl_seconds' => $ttl,
            'storage' => 'redis',
        ]);
    }

    public function clear(Request $request): JsonResponse
    {
        [$user, $guestId] = $this->resolveActors($request);
        $keys = [];
        if ($user) {
            $keys[] = "stockly:cart:u:{$user->id}";
        }
        if ($guestId) {
            $keys[] = "stockly:cart:g:{$guestId}";
        }
        RedisStore::unlink($keys);

        return response()->json(['cleared' => true, 'items' => []]);
    }

    /**
     * Resolves optional authenticated user + sanitized guest ID.
     *
     * @return array{0: User|null, 1: string|null}
     */
    private function resolveActors(Request $request): array
    {
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if (!$user && ($bearer = $request->bearerToken())) {
            $hash = hash('sha256', $bearer);
            $cached = RedisStore::getJson("stockly:sess:{$hash}");
            if ($cached && !empty($cached['user_id'])) {
                $user = User::find((int) $cached['user_id']);
            } else {
                $token = AuthToken::with('user')->where('token_hash', $hash)->first();
                if ($token && $token->isActive() && $token->user) {
                    $user = $token->user;
                }
            }
        }

        $rawGuest = trim((string) $request->header('X-Cart-Guest-Id', ''));
        $guestId = preg_match('/^[A-Za-z0-9_-]{8,64}$/', $rawGuest) ? $rawGuest : null;

        return [$user, $guestId];
    }

    private function readItems(?string $key): array
    {
        if (!$key) {
            return [];
        }
        $payload = RedisStore::getJson($key);
        $items = $payload['items'] ?? null;
        return is_array($items) ? $items : [];
    }

    private function writeItems(string $key, array $items, int $ttlSeconds): void
    {
        RedisStore::setJson($key, [
            'items' => array_values($items),
            'updated_at' => now()->toIso8601String(),
        ], $ttlSeconds);
    }

    private function normalizeItems(array $items): array
    {
        $bySku = [];
        foreach ($items as $item) {
            $sku = trim((string) ($item['sku'] ?? ''));
            if ($sku === '') {
                continue;
            }
            $maxQty = max(1, (int) ($item['maxQty'] ?? 999));
            $qty = min($maxQty, max(1, (int) ($item['quantity'] ?? 1)));
            $bySku[$sku] = [
                'sku' => $sku,
                'name' => (string) ($item['name'] ?? $sku),
                'price' => round((float) ($item['price'] ?? 0), 2),
                'maxQty' => $maxQty,
                'categoryName' => (string) ($item['categoryName'] ?? 'General'),
                'imageUrl' => isset($item['imageUrl']) && $item['imageUrl'] !== '' ? (string) $item['imageUrl'] : null,
                'quantity' => $qty,
            ];
        }
        return array_values($bySku);
    }

    private function mergeItems(array $primary, array $guest): array
    {
        $merged = [];
        foreach ($primary as $item) {
            if (!empty($item['sku'])) {
                $merged[$item['sku']] = $item;
            }
        }
        foreach ($guest as $item) {
            $sku = $item['sku'] ?? '';
            if ($sku === '') {
                continue;
            }
            if (isset($merged[$sku])) {
                $maxQty = max((int) ($merged[$sku]['maxQty'] ?? 1), (int) ($item['maxQty'] ?? 1));
                $merged[$sku]['maxQty'] = $maxQty;
                $merged[$sku]['quantity'] = min($maxQty, (int) $merged[$sku]['quantity'] + (int) ($item['quantity'] ?? 1));
            } else {
                $merged[$sku] = $item;
            }
        }
        return array_slice(array_values($merged), 0, 50);
    }
}
