<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreOrderRequest;
use App\Models\SaleOrder;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = SaleOrder::with(['partner', 'lines'])->latest('id');

        if ($status = $request->query('status')) {
            if ($status === 'confirmed') {
                $query->whereIn('state', ['sale', 'confirmed']);
            } else {
                $query->where('state', $status);
            }
        }

        if ($partnerId = $request->query('partner_id')) {
            $query->where('partner_id', (int) $partnerId);
        }

        if ($chatId = $request->query('telegram_chat_id')) {
            $query->whereHas('partner', fn ($q) => $q->where('telegram_chat_id', (string) $chatId));
        }

        if ($since = $request->query('since')) {
            $query->where('updated_at', '>=', $since);
        }

        $orders = $query->limit(250)->get();

        // Shape compatible with both Odoo detail UI and Lab 3 Django sync_orders
        $data = $orders->map(fn (SaleOrder $o) => $this->serializeOrder($o));

        return response()->json(['data' => $data]);
    }

    public function store(StoreOrderRequest $request, OrderService $svc): JsonResponse
    {
        $order = $svc->place(
            $request->validated(),
            $request->header('Idempotency-Key'),
            $request->attributes->get('request_id')
        );

        return response()->json($this->serializeOrder($order), 201);
    }

    public function show(string $idOrRef): JsonResponse
    {
        $order = $this->findOrder($idOrRef);

        return response()->json($this->serializeOrder($order, includeMessages: true));
    }

    public function confirm(string $idOrRef, Request $request, OrderService $svc): JsonResponse
    {
        $order = $svc->confirm($this->findOrder($idOrRef), $request->attributes->get('request_id'));

        return response()->json($this->serializeOrder($order, includeMessages: true));
    }

    public function deliver(string $idOrRef, Request $request, OrderService $svc): JsonResponse
    {
        $order = $svc->deliver($this->findOrder($idOrRef), $request->attributes->get('request_id'));

        return response()->json($this->serializeOrder($order, includeMessages: true));
    }

    public function cancel(string $idOrRef, Request $request, OrderService $svc): JsonResponse
    {
        $order = $svc->cancel(
            $this->findOrder($idOrRef),
            $request->input('reason'),
            $request->attributes->get('request_id')
        );

        return response()->json($this->serializeOrder($order, includeMessages: true));
    }

    public function lock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), true), true));
    }

    public function unlock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), false), true));
    }

    private function findOrder(string $idOrRef): SaleOrder
    {
        $query = SaleOrder::with(['partner', 'lines', 'messages']);
        if (is_numeric($idOrRef)) {
            return $query->findOrFail((int) $idOrRef);
        }

        return $query->where('name', strtoupper(trim($idOrRef)))->firstOrFail();
    }

    private function serializeOrder(SaleOrder $order, bool $includeMessages = false): array
    {
        $firstLine = $order->lines->first();

        $payload = [
            'id' => $order->id,
            'external_id' => $order->id,
            'name' => $order->name,
            'order_ref' => $order->name,
            'partner_id' => $order->partner_id,
            'partner_name' => $order->partner?->name ?? 'Guest',
            'country_code' => $order->partner?->country_code ?? 'US',
            'state' => $order->state->value,
            'status' => $order->state->isConfirmed() ? 'confirmed' : $order->state->value,
            'locked' => $order->locked,
            'delivery_status' => $order->delivery_status->value,
            'pricelist_id' => $order->pricelist_id,
            'currency' => $order->currency,
            'amount_untaxed' => $order->amount_untaxed,
            'amount_tax' => $order->amount_tax,
            'amount_total' => $order->amount_total,
            'picking_ref' => $order->picking_ref,
            'picking_id' => $order->picking_id,
            'source' => $order->source,
            'note' => $order->note,
            'date_order' => ($order->date_order ?? $order->created_at)?->toIso8601String(),
            'created_at' => $order->created_at?->toIso8601String(),
            // Lab 3 single-line convenience attributes
            'sku' => $firstLine?->sku ?? '',
            'quantity' => (int) ($order->lines->sum('product_uom_qty')),
            'partner' => $order->partner,
            'lines' => $order->lines->values(),
        ];

        if ($includeMessages) {
            $payload['messages'] = $order->messages->values();
        }

        return $payload;
    }
}
