<?php

namespace App\Services;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Exceptions\OrderLockedException;
use App\Jobs\SendDeliveryConfirmationEmail;
use App\Jobs\SendOrderConfirmationEmail;
use App\Jobs\SendTelegramNotificationJob;
use App\Models\FiscalPosition;
use App\Models\MailMessage;
use App\Models\Partner;
use App\Models\PaymentTerm;
use App\Models\QuotationTemplate;
use App\Models\SaleOrder;
use App\Models\Tax;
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
        $pricelistId = (int) ($data['pricelist_id'] ?? $partner->pricelist_id ?? 1);
        $template = !empty($data['template_id']) ? QuotationTemplate::with('lines')->find((int) $data['template_id']) : null;
        if (empty($data['lines']) && empty($data['sku']) && $template && $template->lines->isNotEmpty()) {
            $data['lines'] = $template->lines->map(fn ($tl) => [
                'sku' => $tl->sku,
                'quantity' => $tl->quantity,
            ])->all();
        }
        $rawLines = $this->normalizeLines($data);
        $autoConfirm = array_key_exists('auto_confirm', $data) ? (bool) $data['auto_confirm'] : true;
        $source = (string) ($data['source'] ?? 'web');

        $fiscalPos = !empty($data['fiscal_position_id']) ? FiscalPosition::find((int) $data['fiscal_position_id']) : null;
        $preparedLines = $this->priceLines($rawLines, $pricelistId, $requestId, $fiscalPos);

        $untaxed = 0.0;
        $tax = 0.0;
        $total = 0.0;
        $marginTotal = 0.0;
        foreach ($preparedLines as $line) {
            $untaxed += $line['price_subtotal'];
            $tax += $line['price_tax'];
            $total += $line['price_total'];
            $marginTotal += $line['margin'];
        }
        $paymentTermsLabel = $data['payment_terms'] ?? 'immediate';
        if (!empty($data['payment_term_id'])) {
            $pt = PaymentTerm::find((int) $data['payment_term_id']);
            if ($pt) {
                $paymentTermsLabel = $pt->name;
            }
        }
        $validityDate = $data['validity_date'] ?? ($template ? now()->addDays($template->validity_days)->toDateString() : now()->addDays(14)->toDateString());

        $order = DB::transaction(function () use (
            $partner,
            $pricelistId,
            $preparedLines,
            $untaxed,
            $tax,
            $total,
            $marginTotal,
            $paymentTermsLabel,
            $validityDate,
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
                'sales_team_id' => $data['sales_team_id'] ?? null,
                'opportunity_id' => $data['opportunity_id'] ?? null,
                'state' => OrderStatus::Draft,
                'locked' => false,
                'delivery_status' => DeliveryStatus::Pending,
                'pricelist_id' => $pricelistId,
                'currency' => 'USD',
                'amount_untaxed' => round($untaxed, 2),
                'amount_tax' => round($tax, 2),
                'amount_total' => round($total, 2),
                'margin_total' => round($marginTotal, 2),
                'validity_date' => $validityDate,
                'payment_terms' => $paymentTermsLabel,
                'payment_term_id' => $data['payment_term_id'] ?? null,
                'fiscal_position_id' => $data['fiscal_position_id'] ?? null,
                'invoicing_policy' => $data['invoicing_policy'] ?? 'ordered',
                'invoice_status' => 'nothing',
                'payment_state' => $autoConfirm ? 'paid' : ($data['payment_state'] ?? 'unpaid'),
                'client_order_ref' => $data['client_order_ref'] ?? null,
                'salesperson_id' => $data['salesperson_id'] ?? null,
                'template_id' => $data['template_id'] ?? null,
                'optional_lines' => $data['optional_lines'] ?? null,
                'utm_campaign' => $data['utm_campaign'] ?? null,
                'utm_medium' => $data['utm_medium'] ?? null,
                'utm_source' => $data['utm_source'] ?? null,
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

    public function confirm(SaleOrder $order, ?string $requestId = null, bool $skipConfirmationEmail = false): SaleOrder
    {
        return DB::transaction(function () use ($order, $requestId, $skipConfirmationEmail): SaleOrder {
            $locked = SaleOrder::with(['partner', 'lines'])->lockForUpdate()->findOrFail($order->id);
            if ($locked->state->isConfirmed()) {
                return $locked;
            }
            if ($locked->state === OrderStatus::Cancel) {
                throw ValidationException::withMessages(['state' => ['Cancelled orders cannot be confirmed.']]);
            }
            return $this->confirmOrderInternal($locked, $requestId, null, $skipConfirmationEmail);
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
        CrmService::syncOrderLifecycle(
            $order,
            'Order Delivered',
            "Sales order {$order->name} (\$" . number_format((float) $order->amount_total, 2) . ') was marked delivered.'
        );
        AuditLogger::record('order.delivered', 'sale_order', $order->name, ['picking_ref' => $order->picking_ref]);
        RedisStore::publishEvent('order.delivered', [
            'order_name' => $order->name,
            'partner_id' => $order->partner_id,
            'state' => $order->state->value,
        ]);
        $chatId = (string) ($order->partner?->telegram_chat_id ?? '');
        if ($chatId !== '') {
            $row = [
                ['text' => '📍 Track Order', 'callback_data' => "/track {$order->name}"],
                ['text' => '🧾 My Orders', 'callback_data' => '/orders'],
            ];
            $buttons = [$row];
            if ($openShop = TelegramNotifier::buildWebAppButton('🛍 Open Shop', '/')) {
                $buttons[] = [$openShop];
            }
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Delivered: {$order->name}",
                "🚚 <b>Your order has arrived · " . e($order->name) . "</b>\n\n"
                . "Your Stockly order has been marked delivered.\n"
                . "Thanks for shopping with us!",
                false,
                $order->id,
                $buttons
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
        CrmService::syncOrderLifecycle(
            $order,
            'Order Cancelled',
            "Linked order {$order->name} (\$" . number_format((float) $order->amount_total, 2) . ') was cancelled and reserved stock was released.'
        );
        AuditLogger::record('order.cancelled', 'sale_order', $order->name, ['reason' => $reason]);
        if (!empty($order->partner?->email)) {
            $reasonLine = $reason ? "\nReason: {$reason}" : '';
            SmtpMailer::send(
                (string) $order->partner->email,
                "Order Cancelled: {$order->name}",
                "Hello " . ($order->partner?->name ?? 'Customer') . ",\n\nYour order {$order->name} (\$" . number_format((float) $order->amount_total, 2) . " USD) has been cancelled and any reserved inventory has been released.{$reasonLine}",
                'sale.order',
                $order->id,
            );
        }
        RedisStore::publishEvent('order.cancelled', [
            'order_name' => $order->name,
            'partner_id' => $order->partner_id,
            'state' => $order->state->value,
        ]);
        if ($chatId !== '') {
            $custRow = [
                ['text' => '📦 Browse Catalog', 'callback_data' => 'cat:view:0:'],
                ['text' => '🧾 My Orders', 'callback_data' => '/orders'],
            ];
            $custBtns = [$custRow];
            if ($openShop = TelegramNotifier::buildWebAppButton('🛍 Open Shop', '/')) {
                $custBtns[] = [$openShop];
            }
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Cancelled: {$order->name}",
                "<b>Order Cancelled · " . e($order->name) . "</b>\n\n"
                . "Your order of <b>\$" . number_format($order->amount_total, 2) . " USD</b> has been cancelled and any reserved items were released.",
                false,
                $order->id,
                $custBtns
            );
        }

        $adminRow = [
            ['text' => '📋 Recent Orders', 'callback_data' => '/admin_orders'],
            ['text' => '📦 Inventory', 'callback_data' => '/admin_inventory'],
        ];
        $adminBtns = [$adminRow];
        if ($openErp = TelegramNotifier::buildWebAppButton('📊 Open ERP', '/orders')) {
            $adminBtns[] = [$openErp];
        }
        SendTelegramNotificationJob::dispatch(
            '',
            "Admin Cancellation Alert: {$order->name}",
            "⚠️ <b>Order Cancelled · " . e($order->name) . "</b>\n\n"
            . "<b>Customer:</b> " . e($order->partner?->name ?? 'Guest') . "\n"
            . "<b>Amount:</b> \$" . number_format($order->amount_total, 2) . " USD\n"
            . "Reserved stock returned to warehouse.",
            true,
            $order->id,
            $adminBtns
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

    private function confirmOrderInternal(SaleOrder $order, ?string $requestId, ?string $idempotencyKey, bool $skipConfirmationEmail = false): SaleOrder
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
        $order->invoice_status = 'to_invoice';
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

        if (!$skipConfirmationEmail) {
            SendOrderConfirmationEmail::dispatch($order);
        }
        CrmService::syncOrderLifecycle(
            $order,
            'Quotation Confirmed',
            "Order {$order->name} confirmed (\$" . number_format((float) $order->amount_total, 2) . " USD, picking {$pickingRef}).",
            true
        );
        AuditLogger::record('order.confirmed', 'sale_order', $order->name, [
            'amount_total' => $order->amount_total,
            'picking_ref' => $pickingRef,
            'source' => $order->source,
        ]);
        RedisStore::publishEvent('order.confirmed', [
            'order_name' => $order->name,
            'partner_id' => $order->partner_id,
            'amount_total' => $order->amount_total,
            'state' => $order->state->value,
        ]);

        $chatId = (string) ($order->partner?->telegram_chat_id ?? '');
        if ($chatId !== '') {
            $custBtns = [[
                ['text' => '📍 Track Order', 'callback_data' => "/track {$order->name}"],
                ['text' => '🧾 My Orders', 'callback_data' => '/orders'],
            ]];
            if ($openShop = TelegramNotifier::buildWebAppButton('🛍 Open Shop', '/')) {
                $custBtns[] = [$openShop];
            }
            SendTelegramNotificationJob::dispatch(
                $chatId,
                "Order Confirmed: {$order->name}",
                "✅ <b>Order Confirmed · " . e($order->name) . "</b>\n\n"
                . "We’ve received your order and reserved your items in our warehouse.\n"
                . "<b>Total Paid:</b> \$" . number_format($order->amount_total, 2) . " USD",
                false,
                $order->id,
                $custBtns
            );
        }

        $adminBtns = [[
            ['text' => '📋 Recent Orders', 'callback_data' => '/admin_orders'],
            ['text' => '📦 Inventory', 'callback_data' => '/admin_inventory'],
        ]];
        if ($openErp = TelegramNotifier::buildWebAppButton('📊 Open ERP', '/orders')) {
            $adminBtns[] = [$openErp];
        }
        SendTelegramNotificationJob::dispatch(
            '',
            "Admin New Order: {$order->name}",
            "📦 <b>New Sales Order · " . e($order->name) . "</b>\n\n"
            . "<b>Customer:</b> " . e($order->partner?->name ?? 'Guest') . "\n"
            . "<b>Channel:</b> <code>" . e($order->source ?? 'web') . "</code>\n"
            . "<b>Total:</b> \$" . number_format($order->amount_total, 2) . " USD",
            true,
            $order->id,
            $adminBtns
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
                'tax_id' => isset($l['tax_id']) ? (int) $l['tax_id'] : null,
                'uom_name' => $l['uom_name'] ?? 'Units',
                'display_type' => $l['display_type'] ?? 'line',
            ], $data['lines']);
        }

        return [[
            'sku' => (string) $data['sku'],
            'quantity' => (float) $data['quantity'],
            'discount' => isset($data['discount']) ? (float) $data['discount'] : null,
            'tax_id' => isset($data['tax_id']) ? (int) $data['tax_id'] : null,
            'uom_name' => $data['uom_name'] ?? 'Units',
            'display_type' => 'line',
        ]];
    }

    private function priceLines(array $rawLines, int $pricelistId, ?string $requestId, ?FiscalPosition $fiscalPos = null): array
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
            $purchaseCost = (float) ($product['standard_price'] ?? 0.0);
            $discount = $raw['discount'] ?? (float) ($priceEval['discount_pct'] ?? 0.0);

            $effectiveUnit = $raw['discount'] !== null
                ? $unitPrice * (1 - ($discount / 100.0))
                : $unitPrice;

            $subtotal = round($effectiveUnit * $qty, 2);
            $taxRate = 0.0;
            if (!empty($raw['tax_id'])) {
                $t = Tax::find((int) $raw['tax_id']);
                if ($t) {
                    $taxRate = $t->amount / 100.0;
                }
            }
            if ($fiscalPos && $fiscalPos->tax_rate_override !== null) {
                $taxRate = $fiscalPos->tax_rate_override / 100.0;
            }
            $taxAmount = round($subtotal * $taxRate, 2);
            $total = round($subtotal + $taxAmount, 2);
            $margin = round($subtotal - ($purchaseCost * $qty), 2);

            $prepared[] = [
                'sku' => $sku,
                'product_name' => $productName,
                'category_name' => $categoryName,
                'product_uom_qty' => $qty,
                'uom_name' => $raw['uom_name'] ?? ($product['uom_name'] ?? 'Units'),
                'qty_delivered' => 0,
                'qty_invoiced' => 0,
                'price_unit' => round($unitPrice, 2),
                'purchase_cost' => round($purchaseCost, 2),
                'margin' => $margin,
                'old_price' => round($oldPrice, 2),
                'discount' => round($discount, 2),
                'tax_rate' => round($taxRate * 100, 3),
                'tax_id' => $raw['tax_id'] ?? null,
                'display_type' => $raw['display_type'] ?? 'line',
                'price_subtotal' => $subtotal,
                'price_tax' => $taxAmount,
                'price_total' => $total,
            ];
        }

        return $prepared;
    }
}
