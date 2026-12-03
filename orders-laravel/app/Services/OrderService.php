<?php

namespace App\Services;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Exceptions\OrderLockedException;
use App\Jobs\SendDeliveryConfirmationEmail;
use App\Jobs\SendOrderConfirmationEmail;
use App\Jobs\SendTelegramNotificationJob;
use App\Models\MailMessage;
use App\Models\Partner;
use App\Models\SaleOrder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class OrderService
{
    public function __construct(
        private readonly InventoryClient $inventory,
        private readonly SequenceService $sequence,
    ) {
    }

    public function place(array $data, ?string $idempotencyKey = null, ?string $requestId = null): SaleOrder
    {
        if ($idempotencyKey !== null && $idempotencyKey !== '') {
            $existing = SaleOrder::with(['partner', 'lines', 'messages'])
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existing) {
                return $existing;
            }
        }

        $partner = $this->resolvePartner($data);
        $pricelistId = (int) ($data['pricelist_id'] ?? 1);
        $rawLines = $this->normalizeLines($data);
        $autoConfirm = array_key_exists('auto_confirm', $data) ? (bool) $data['auto_confirm'] : true;
        $source = (string) ($data['source'] ?? 'web');

        $preparedLines = $this->priceLines($rawLines, $pricelistId, $requestId);

        $untaxed = 0.0;
        $tax = 0.0;
        $total = 0.0;
        foreach ($preparedLines as $line) {
            $untaxed += $line['price_subtotal'];
            $tax += $line['price_tax'];
            $total += $line['price_total'];
        }

        $order = DB::transaction(function () use (
            $partner,
            $pricelistId,
            $preparedLines,
            $untaxed,
            $tax,
            $total,
            $source,
            $idempotencyKey,
            $data,
            $autoConfirm,
            $requestId
        ): SaleOrder {
            $orderName = $this->sequence->nextByCode('sale.order');

            $order = SaleOrder::create([
                'name' => $orderName,
                'partner_id' => $partner->id,
                'state' => OrderStatus::Draft,
                'locked' => false,
                'delivery_status' => DeliveryStatus::Pending,
                'pricelist_id' => $pricelistId,
                'currency' => 'USD',
                'amount_untaxed' => round($untaxed, 2),
                'amount_tax' => round($tax, 2),
                'amount_total' => round($total, 2),
                'source' => $source,
                'idempotency_key' => $idempotencyKey ?: null,
                'note' => $data['note'] ?? null,
            ]);

            foreach ($preparedLines as $line) {
                $order->lines()->create($line);
            }

            MailMessage::create([
                'model' => 'sale.order',
                'res_id' => $order->id,
                'channel' => 'chatter',
                'recipient' => $partner->email,
                'subject' => "Quotation {$order->name} created",
                'body' => "Order {$order->name} created via {$source} with " . count($preparedLines) . ' line(s).',
                'status' => 'logged',
            ]);

            if ($autoConfirm) {
                $order = $this->confirmOrderInternal($order, $requestId, $idempotencyKey);
            } else {
                AuditLogger::record('order.created_draft', 'sale_order', $order->name, [
                    'amount_total' => $order->amount_total,
                    'source' => $source,
                ]);
            }

            return $order;
        });

        return $order->load(['partner', 'lines', 'messages']);
    }

    public function confirm(SaleOrder $order, ?string $requestId = null): SaleOrder
    {
        if ($order->state->isConfirmed()) {
            return $order->load(['partner', 'lines', 'messages']);
        }
        if ($order->state === OrderStatus::Cancel) {
            throw ValidationException::withMessages(['state' => ['Cancelled orders cannot be confirmed.']]);
        }

        return DB::transaction(function () use ($order, $requestId): SaleOrder {
            return $this->confirmOrderInternal($order, $requestId, null);
        })->load(['partner', 'lines', 'messages']);
    }

    public function deliver(SaleOrder $order, ?string $requestId = null): SaleOrder
    {
        if (!$order->state->isConfirmed()) {
            throw ValidationException::withMessages(['state' => ['Only confirmed orders can be delivered.']]);
        }

        if ($order->picking_id) {
            $this->inventory->validatePicking((int) $order->picking_id, $requestId);
        }

        DB::transaction(function () use ($order): void {
            $order->load('lines', 'partner');
            foreach ($order->lines as $line) {
                $line->qty_delivered = $line->product_uom_qty;
                $line->save();
            }
            $order->delivery_status = DeliveryStatus::Full;
            $order->save();

            MailMessage::create([
                'model' => 'sale.order',
                'res_id' => $order->id,
                'channel' => 'chatter',
                'recipient' => $order->partner?->email,
                'subject' => "Delivery validated for {$order->name}",
                'body' => "All items on {$order->name} were marked delivered.",
                'status' => 'logged',
            ]);
        });

        SendDeliveryConfirmationEmail::dispatch($order);
        AuditLogger::record('order.delivered', 'sale_order', $order->name, ['picking_ref' => $order->picking_ref]);
        $chatId = (string) ($order->partner?->telegram_chat_id ?? '');
        if ($chatId !== '') {
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Delivered: {$order->name}",
                "<b>Order {$order->name} Delivered</b>\nYour package has been shipped and marked delivered.",
                false,
                $order->id
            );
        }

        return $order->fresh(['partner', 'lines', 'messages']);
    }

    public function cancel(SaleOrder $order, ?string $reason = null, ?string $requestId = null): SaleOrder
    {
        if ($order->locked) {
            throw new OrderLockedException($order->name);
        }
        if ($order->state === OrderStatus::Cancel) {
            return $order->load(['partner', 'lines', 'messages']);
        }

        $order->loadMissing('lines', 'partner');
        $wasConfirmed = $order->state->isConfirmed();

        if ($wasConfirmed) {
            $fallbackLines = $order->lines->map(fn ($l) => [
                'sku' => $l->sku,
                'qty' => $l->product_uom_qty,
            ])->all();
            $this->inventory->releaseByOrigin($order->name, $fallbackLines, $requestId);
        }

        DB::transaction(function () use ($order, $reason): void {
            $order->state = OrderStatus::Cancel;
            $order->save();

            $reasonNote = $reason ? " Reason: {$reason}" : '';
            MailMessage::create([
                'model' => 'sale.order',
                'res_id' => $order->id,
                'channel' => 'chatter',
                'recipient' => $order->partner?->email,
                'subject' => "Order {$order->name} cancelled",
                'body' => "Order {$order->name} cancelled and reserved stock released.{$reasonNote}",
                'status' => 'logged',
            ]);
        });

        $chatId = (string) ($order->partner?->telegram_chat_id ?? '');
        AuditLogger::record('order.cancelled', 'sale_order', $order->name, ['reason' => $reason]);
        if ($chatId !== '') {
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Cancelled: {$order->name}",
                "<b>Order {$order->name} Cancelled</b>\nReserved stock has been released.",
                false,
                $order->id
            );
        }

        SendTelegramNotificationJob::dispatch(
            '',
            "Admin Cancellation Alert: {$order->name}",
            "<b>Cancellation Alert</b>\nOrder <code>{$order->name}</code> (\$" . number_format($order->amount_total, 2) . ") was cancelled.\nStock released back to inventory.",
            true,
            $order->id
        );

        return $order->fresh(['partner', 'lines', 'messages']);
    }

    public function setLock(SaleOrder $order, bool $locked): SaleOrder
    {
        $order->locked = $locked;
        $order->save();

        MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'chatter',
            'recipient' => null,
            'subject' => $locked ? "Order {$order->name} locked" : "Order {$order->name} unlocked",
            'body' => $locked ? 'Order locked against cancellation.' : 'Order unlocked.',
            'status' => 'logged',
        ]);

        AuditLogger::record($locked ? 'order.locked' : 'order.unlocked', 'sale_order', $order->name);

        return $order->fresh(['partner', 'lines', 'messages']);
    }

    private function confirmOrderInternal(SaleOrder $order, ?string $requestId, ?string $idempotencyKey): SaleOrder
    {
        $order->loadMissing('lines', 'partner');

        $reserveLines = $order->lines->map(fn ($line) => [
            'sku' => $line->sku,
            'qty' => $line->product_uom_qty,
        ])->all();

        $res = $this->inventory->reserveBatch($order->name, $reserveLines, $requestId, $idempotencyKey);

        $pickingRef = $res['name'] ?? ($res['picking']['name'] ?? null);
        $pickingId = $res['id'] ?? ($res['picking']['id'] ?? null);

        $order->state = OrderStatus::Sale;
        $order->date_order = $order->date_order ?? now();
        $order->picking_ref = $pickingRef;
        $order->picking_id = $pickingId ? (int) $pickingId : null;
        $order->save();

        MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'chatter',
            'recipient' => $order->partner?->email,
            'subject' => "Order {$order->name} confirmed",
            'body' => "Stock reserved in Inventory ({$pickingRef}). Confirmation queued.",
            'status' => 'logged',
        ]);

        SendOrderConfirmationEmail::dispatch($order);
        AuditLogger::record('order.confirmed', 'sale_order', $order->name, [
            'amount_total' => $order->amount_total,
            'picking_ref' => $pickingRef,
            'source' => $order->source,
        ]);

        $chatId = (string) ($order->partner?->telegram_chat_id ?? '');
        if ($chatId !== '') {
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Confirmed: {$order->name}",
                "<b>Order {$order->name} Confirmed</b>\nTotal: \$" . number_format($order->amount_total, 2) . "\nStatus: Stock Reserved",
                false,
                $order->id
            );
        }

        SendTelegramNotificationJob::dispatch(
            '',
            "Admin New Order: {$order->name}",
            "<b>New Sales Order {$order->name}</b>\nCustomer: " . e($order->partner?->name ?? 'Guest') . "\nTotal: \$" . number_format($order->amount_total, 2),
            true,
            $order->id
        );

        return $order;
    }

    private function resolvePartner(array $data): Partner
    {
        if (!empty($data['partner_id'])) {
            $partner = Partner::find($data['partner_id']);
            if ($partner) {
                return $partner;
            }
        }

        if (!empty($data['telegram_chat_id'])) {
            $partner = Partner::where('telegram_chat_id', (string) $data['telegram_chat_id'])->first();
            if ($partner) {
                return $partner;
            }
            return Partner::create([
                'name' => $data['customer_name'] ?? ('Telegram User ' . $data['telegram_chat_id']),
                'email' => $data['customer_email'] ?? null,
                'country_code' => strtoupper((string) ($data['country_code'] ?? 'US')),
                'telegram_chat_id' => (string) $data['telegram_chat_id'],
                'telegram_username' => $data['telegram_username'] ?? null,
                'segment' => 'women',
            ]);
        }

        return Partner::firstOrCreate(
            ['email' => 'guest@stockly.local'],
            [
                'name' => $data['customer_name'] ?? 'Retail Guest',
                'country_code' => strtoupper((string) ($data['country_code'] ?? 'US')),
                'city' => 'New York',
                'segment' => 'women',
            ]
        );
    }

    private function normalizeLines(array $data): array
    {
        if (!empty($data['lines']) && is_array($data['lines'])) {
            return array_map(fn (array $l) => [
                'sku' => (string) $l['sku'],
                'quantity' => (float) $l['quantity'],
                'discount' => isset($l['discount']) ? (float) $l['discount'] : null,
            ], $data['lines']);
        }

        return [[
            'sku' => (string) $data['sku'],
            'quantity' => (float) $data['quantity'],
            'discount' => isset($data['discount']) ? (float) $data['discount'] : null,
        ]];
    }

    private function priceLines(array $rawLines, int $pricelistId, ?string $requestId): array
    {
        $prepared = [];
        foreach ($rawLines as $raw) {
            $sku = $raw['sku'];
            $qty = $raw['quantity'];

            $product = $this->inventory->getProduct($sku, $requestId);
            $priceEval = $this->inventory->getPrice($sku, $qty, $pricelistId, $requestId);

            $productName = $product['name'] ?? $sku;
            $categoryName = $product['category_name'] ?? 'Apparel';
            $oldPrice = (float) ($product['old_price'] ?? ($product['list_price'] ?? 100.00));
            $unitPrice = (float) ($priceEval['unit_price'] ?? ($product['price'] ?? 100.00));
            $discount = $raw['discount'] ?? (float) ($priceEval['discount_pct'] ?? 0.0);

            // If a manual line discount is passed on top of base price
            $effectiveUnit = $raw['discount'] !== null
                ? $unitPrice * (1 - ($discount / 100.0))
                : $unitPrice;

            $subtotal = round($effectiveUnit * $qty, 2);
            $taxRate = 0.0;
            $taxAmount = round($subtotal * $taxRate, 2);
            $total = round($subtotal + $taxAmount, 2);

            $prepared[] = [
                'sku' => $sku,
                'product_name' => $productName,
                'category_name' => $categoryName,
                'product_uom_qty' => $qty,
                'qty_delivered' => 0,
                'price_unit' => round($unitPrice, 2),
                'old_price' => round($oldPrice, 2),
                'discount' => round($discount, 2),
                'tax_rate' => $taxRate,
                'price_subtotal' => $subtotal,
                'price_tax' => $taxAmount,
                'price_total' => $total,
            ];
        }

        return $prepared;
    }
}
