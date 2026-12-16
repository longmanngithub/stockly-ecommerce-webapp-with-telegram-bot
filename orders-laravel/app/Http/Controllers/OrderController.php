<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\StoreOrderRequest;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\CrmService;
use App\Services\DataMasker;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = SaleOrder::with(['partner', 'lines'])->latest('id');

        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        $isInternal = $request->attributes->get('is_internal_service') === true;

        // Customer BOLA/IDOR isolation & permission enforcement for staff
        if (!$isInternal && $authUser && !$authUser->isStaff()) {
            $query->where('partner_id', (int) ($authUser->partner_id ?? 0));
        } else {
            if (!$isInternal && $authUser && !$authUser->hasPermission('orders.read')) {
                return response()->json(['error' => 'forbidden', 'message' => 'Missing orders.read permission.'], 403);
            }
            if ($partnerId = $request->query('partner_id')) {
                $query->where('partner_id', (int) $partnerId);
            }
        }

        if ($status = $request->query('status')) {
            if ($status === 'confirmed') {
                $query->whereIn('state', ['sale', 'confirmed']);
            } elseif ($status !== 'all') {
                $query->where('state', $status);
            }
        }

        if ($source = $request->query('source')) {
            if ($source !== 'all') {
                $query->where('source', $source);
            }
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhereHas('partner', fn ($pq) => $pq->where('name', 'like', "%{$search}%"));
            });
        }

        if ($chatId = $request->query('telegram_chat_id')) {
            $query->whereHas('partner', fn ($q) => $q->where('telegram_chat_id', (string) $chatId));
        }

        if ($since = $request->query('since')) {
            $query->where('updated_at', '>=', $since);
        }

        $isStaff = $this->isStaffRequest($request);
        $perPageRaw = $request->query('per_page');
        if ($perPageRaw === 'all') {
            $orders = $query->limit(500)->get();
            return response()->json([
                'data' => $orders->map(fn (SaleOrder $o) => $this->serializeOrder($o, false, $isStaff)),
                'meta' => [
                    'page' => 1,
                    'per_page' => $orders->count(),
                    'total' => $orders->count(),
                    'total_pages' => 1,
                ],
            ]);
        }

        $perPage = min(100, max(5, (int) ($perPageRaw ?? 15)));
        $paginator = $query->paginate($perPage);
        $data = collect($paginator->items())->map(fn (SaleOrder $o) => $this->serializeOrder($o, false, $isStaff));

        return response()->json([
            'data' => $data,
            'meta' => [
                'page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'total_pages' => $paginator->lastPage(),
                'has_more' => $paginator->hasMorePages(),
            ],
        ]);
    }

    public function store(StoreOrderRequest $request, OrderService $svc): JsonResponse
    {
        $payload = $request->validated();

        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        $isInternal = $request->attributes->get('is_internal_service') === true;

        // Strict customer isolation & payment integrity: non-staff buyers cannot forge discounts,
        // override another customer's partner_id, or mark an order paid/confirmed before settlement.
        if (!$isInternal && $authUser && !$authUser->isStaff()) {
            if (!$authUser->partner_id) {
                $partner = \App\Models\Partner::firstOrCreate(
                    ['email' => strtolower($authUser->email)],
                    ['name' => $authUser->name, 'country_code' => 'US']
                );
                $authUser->partner_id = $partner->id;
                $authUser->save();
            }
            $payload['partner_id'] = $authUser->partner_id;
            $payload['auto_confirm'] = false;
            $payload['payment_state'] = 'unpaid';
            unset($payload['pricelist_id'], $payload['sales_team_id'], $payload['opportunity_id'], $payload['fiscal_position_id'], $payload['invoicing_policy']);
            if (!empty($payload['lines']) && is_array($payload['lines'])) {
                $payload['lines'] = array_map(function (array $line) {
                    $line['discount'] = 0;
                    return $line;
                }, $payload['lines']);
            }
        } elseif (!$isInternal && $authUser && !$authUser->hasPermission('orders.write')) {
            return response()->json(['error' => 'forbidden', 'message' => 'Missing orders.write permission.'], 403);
        }

        $order = $svc->place(
            $payload,
            $request->header('Idempotency-Key'),
            $request->attributes->get('request_id')
        );

        if ($order->opportunity_id) {
            CrmService::syncOrderLifecycle(
                $order,
                'Quotation Linked',
                "Quotation {$order->name} (\$" . number_format((float) $order->amount_total, 2) . ") created and linked.",
                true
            );
        }

        return response()->json($this->serializeOrder($order, false, $this->isStaffRequest($request)), 201);
    }

    public function show(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        if (!$this->canAccessOrder($request, $order, 'orders.read')) {
            return response()->json(['error' => 'forbidden', 'message' => 'You cannot view another customer’s order.'], 403);
        }

        return response()->json($this->serializeOrder($order, includeMessages: true, isStaff: $this->isStaffRequest($request)));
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
        $order = $this->findOrder($idOrRef);
        if (!$this->canAccessOrder($request, $order, 'orders.write')) {
            return response()->json(['error' => 'forbidden', 'message' => 'You cannot cancel another customer’s order.'], 403);
        }

        $updated = $svc->cancel(
            $order,
            $request->input('reason'),
            $request->attributes->get('request_id')
        );

        return response()->json($this->serializeOrder($updated, includeMessages: true, isStaff: $this->isStaffRequest($request)));
    }

    public function lock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), true), true));
    }

    public function unlock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), false), true));
    }

    private function isStaffRequest(Request $request): bool
    {
        if ($request->attributes->get('is_internal_service') === true) {
            return true;
        }
        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        return $authUser !== null && $authUser->isStaff();
    }

    private function canAccessOrder(Request $request, SaleOrder $order, string $staffPermission = 'orders.read'): bool
    {
        if ($request->attributes->get('is_internal_service') === true) {
            return true;
        }
        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        if (!$authUser) {
            return false;
        }
        if ($authUser->isStaff()) {
            return $authUser->hasPermission($staffPermission);
        }

        return (int) $order->partner_id === (int) $authUser->partner_id;
    }

    private function findOrder(string $idOrRef): SaleOrder
    {
        $query = SaleOrder::with(['partner', 'salesTeam', 'opportunity', 'lines', 'messages']);
        if (is_numeric($idOrRef)) {
            return $query->findOrFail((int) $idOrRef);
        }

        return $query->where('name', strtoupper(trim($idOrRef)))->firstOrFail();
    }

    private function serializeOrder(SaleOrder $order, bool $includeMessages = false, bool $isStaff = true): array
    {
        $order->loadMissing(['salesTeam', 'opportunity']);
        $firstLine = $order->lines->first();

        $payload = [
            'id' => $order->id,
            'external_id' => $order->id,
            'name' => $order->name,
            'order_ref' => $order->name,
            'partner_id' => $order->partner_id,
            'partner_name' => $order->partner?->name ?? 'Guest',
            'country_code' => $order->partner?->country_code ?? 'US',
            'sales_team_id' => $order->sales_team_id,
            'sales_team_name' => $order->salesTeam?->name,
            'opportunity_id' => $order->opportunity_id,
            'opportunity_ref' => $order->opportunity?->reference,
            'state' => $order->state->value,
            'status' => $order->state->isConfirmed() ? 'confirmed' : $order->state->value,
            'locked' => $order->locked,
            'delivery_status' => $order->delivery_status->value,
            'invoicing_policy' => $order->invoicing_policy ?? 'ordered',
            'invoice_status' => $order->invoice_status ?? ($order->state->isConfirmed() ? 'to_invoice' : 'nothing'),
            'payment_state' => $order->payment_state ?? ($order->state->isConfirmed() ? 'paid' : 'unpaid'),
            'pricelist_id' => $order->pricelist_id,
            'payment_terms' => $order->payment_terms ?? 'immediate',
            'payment_term_id' => $order->payment_term_id,
            'fiscal_position_id' => $order->fiscal_position_id,
            'validity_date' => $order->validity_date?->toDateString(),
            'currency' => $order->currency,
            'amount_untaxed' => $order->amount_untaxed,
            'amount_tax' => $order->amount_tax,
            'amount_total' => $order->amount_total,
            'picking_ref' => $order->picking_ref,
            'picking_id' => $order->picking_id,
            'source' => $order->source,
            'utm_campaign' => $order->utm_campaign,
            'utm_medium' => $order->utm_medium,
            'utm_source' => $order->utm_source,
            'signed_by' => $order->signed_by,
            'signed_at' => $order->signed_at?->toIso8601String(),
            'optional_lines' => $order->optional_lines ?? [],
            'template_id' => $order->template_id,
            'note' => $order->note,
            'date_order' => ($order->date_order ?? $order->created_at)?->toIso8601String(),
            'created_at' => $order->created_at?->toIso8601String(),
            'sku' => $firstLine?->sku ?? '',
            'quantity' => (int) ($order->lines->sum('product_uom_qty')),
            'partner' => DataMasker::maskPartner($order->partner, false),
            'lines' => $order->lines->values(),
        ];

        if ($isStaff) {
            $payload['margin_total'] = $order->margin_total ?? 0;
        }

        if ($includeMessages) {
            $payload['messages'] = $order->messages->values();
        }

        return $payload;
    }

    public function sendQuotation(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        $order->loadMissing(['partner', 'lines']);
        if ($order->state !== \App\Enums\OrderStatus::Draft && $order->state !== \App\Enums\OrderStatus::Sent) {
            return response()->json(['error' => 'invalid_state', 'message' => 'Only draft or sent quotations can be sent.'], 422);
        }
        $order->state = \App\Enums\OrderStatus::Sent;
        if (!$order->validity_date) {
            $order->validity_date = now()->addDays(14)->toDateString();
        }
        $order->save();

        $recipientEmail = trim((string) ($request->input('recipient_email') ?: ($order->partner?->email ?? '')));
        $customerName = $order->partner?->name ?: 'Customer';
        $validUntil = $order->validity_date?->toDateString() ?? now()->addDays(14)->toDateString();
        $frontendBase = rtrim((string) config('app.frontend_url', 'http://localhost:3000'), '/');
        $payLink = "{$frontendBase}/?pay=" . urlencode($order->name) . '&method=stripe';

        $itemLinesText = $order->lines->map(function ($line): string {
            $qty = rtrim(rtrim(number_format((float) $line->product_uom_qty, 2, '.', ''), '0'), '.');
            $unit = number_format((float) $line->price_unit, 2);
            $total = number_format((float) $line->price_total, 2);
            return "- {$line->product_name} ({$line->sku}) × {$qty} @ \${$unit} = \${$total}";
        })->implode("\n");

        $emailBody = "Hello {$customerName},\n\n"
            . "Here is your Stockly quotation {$order->name} (valid until {$validUntil}):\n\n"
            . ($itemLinesText !== '' ? "{$itemLinesText}\n\n" : '')
            . 'Subtotal: $' . number_format((float) $order->amount_untaxed, 2) . " USD\n"
            . 'Tax: $' . number_format((float) $order->amount_tax, 2) . " USD\n"
            . 'Total Due: $' . number_format((float) $order->amount_total, 2) . " USD\n\n"
            . "Review & complete payment online:\n{$payLink}\n\n"
            . "Thank you,\nStockly Sales Team";

        $emailMsg = \App\Services\SmtpMailer::send(
            $recipientEmail,
            "Stockly Quotation {$order->name} (\$" . number_format((float) $order->amount_total, 2) . " USD)",
            $emailBody,
            'sale.order',
            $order->id,
        );

        $telegramStatus = 'skipped';
        $chatId = trim((string) ($order->partner?->telegram_chat_id ?? ''));
        if ($chatId !== '') {
            $tgLines = $order->lines->take(8)->map(function ($line): string {
                $qty = rtrim(rtrim(number_format((float) $line->product_uom_qty, 2, '.', ''), '0'), '.');
                return '• ' . e($line->product_name) . " × {$qty} — <b>\$" . number_format((float) $line->price_total, 2) . '</b>';
            })->implode("\n");

            $tgText = "📄 <b>Quotation · " . e($order->name) . "</b>\n\n"
                . ($tgLines !== '' ? "{$tgLines}\n\n" : '')
                . '<b>Total Due:</b> $' . number_format((float) $order->amount_total, 2) . " USD\n"
                . "<b>Valid Until:</b> {$validUntil}\n\n"
                . 'Choose a payment option below to confirm your order.';

            $stripeBtn = \App\Services\TelegramNotifier::buildWebAppButton('💳 Pay with Stripe', '/?pay=' . urlencode($order->name) . '&method=stripe')
                ?? ['text' => '💳 Pay with Stripe', 'callback_data' => "pay:stripe:{$order->name}"];

            $tgButtons = [
                [
                    ['text' => '📱 Pay with CutLuy KHQR', 'callback_data' => "pay:cutluy:{$order->name}"],
                    $stripeBtn,
                ],
                [
                    ['text' => "📍 View {$order->name}", 'callback_data' => "/track {$order->name}"],
                ],
            ];

            app(\App\Services\TelegramNotifier::class)->send(
                $chatId,
                "Quotation {$order->name} Sent",
                $tgText,
                $order->id,
                $tgButtons
            );
            $lastTg = \App\Models\MailMessage::where('res_id', $order->id)
                ->where('channel', 'telegram')
                ->latest('id')
                ->first();
            $telegramStatus = $lastTg?->status ?? 'logged';
        }

        \App\Services\AuditLogger::record('order.quotation_sent', 'sale_order', $order->name, [
            'email_status' => $emailMsg->status,
            'telegram_status' => $telegramStatus,
        ], $request->attributes->get('auth_user'), $request);

        $serialized = $this->serializeOrder($order->fresh(['partner', 'lines', 'messages']), includeMessages: true);
        $serialized['delivery'] = [
            'email_status' => $emailMsg->status,
            'email_recipient' => $recipientEmail !== '' ? $recipientEmail : null,
            'telegram_status' => $telegramStatus,
            'telegram_chat_id' => $chatId !== '' ? $chatId : null,
        ];

        return response()->json($serialized);
    }

    public function addNote(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        $data = $request->validate([
            'body' => ['required', 'string', 'max:2000'],
            'channel' => ['nullable', 'string', 'in:note,email'],
        ]);
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $msg = \App\Models\MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => $data['channel'] ?? 'note',
            'recipient' => $actor?->email ?? 'staff',
            'subject' => ($data['channel'] ?? 'note') === 'note' ? 'Internal Note' : 'Customer Message',
            'body' => $data['body'],
            'status' => 'logged',
        ]);
        return response()->json($msg, 201);
    }

    public function accept(string $idOrRef, Request $request, OrderService $svc): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        $data = $request->validate([
            'signed_by' => ['required', 'string', 'max:120'],
        ]);
        $order->signed_by = $data['signed_by'];
        $order->signed_at = now();
        $order->save();

        if (!$order->state->isConfirmed()) {
            $order = $svc->confirm($order, $request->attributes->get('request_id'));
        }
        \App\Models\MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'chatter',
            'recipient' => $order->partner?->email ?? 'customer',
            'subject' => "Quotation {$order->name} accepted online",
            'body' => "Digitally signed by {$data['signed_by']} and confirmed.",
            'status' => 'logged',
        ]);
        \App\Services\AuditLogger::record('order.accepted', 'sale_order', $order->name, ['signed_by' => $data['signed_by']], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeOrder($order->fresh(['partner', 'salesTeam', 'lines', 'messages']), true));
    }

    public function duplicate(string $idOrRef, Request $request, OrderService $svc): JsonResponse
    {
        $orig = $this->findOrder($idOrRef);
        $clone = $svc->place([
            'partner_id' => $orig->partner_id,
            'opportunity_id' => $orig->opportunity_id,
            'pricelist_id' => $orig->pricelist_id,
            'sales_team_id' => $orig->sales_team_id,
            'payment_term_id' => $orig->payment_term_id,
            'fiscal_position_id' => $orig->fiscal_position_id,
            'invoicing_policy' => $orig->invoicing_policy ?? 'ordered',
            'payment_terms' => $orig->payment_terms,
            'note' => trim(($orig->note ?? '') . " (Copy of {$orig->name})"),
            'auto_confirm' => false,
            'source' => 'web',
            'lines' => $orig->lines->map(fn ($l) => [
                'sku' => $l->sku,
                'quantity' => $l->product_uom_qty,
                'discount' => $l->discount,
                'uom_name' => $l->uom_name ?? 'Units',
            ])->all(),
        ], null, $request->attributes->get('request_id'));

        return response()->json($this->serializeOrder($clone, true), 201);
    }

    public function addOptional(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        if ($order->locked || $order->state === \App\Enums\OrderStatus::Cancel) {
            return response()->json(['error' => 'invalid_state', 'message' => 'Order cannot be modified.'], 422);
        }
        $data = $request->validate([
            'sku' => ['required', 'string', 'max:40'],
            'product_name' => ['nullable', 'string', 'max:160'],
            'quantity' => ['nullable', 'numeric', 'min:1'],
            'price_unit' => ['required', 'numeric', 'min:0'],
        ]);
        $qty = (float) ($data['quantity'] ?? 1);
        $sub = round($qty * (float) $data['price_unit'], 2);
        $order->lines()->create([
            'sku' => $data['sku'],
            'product_name' => $data['product_name'] ?? $data['sku'],
            'category_name' => 'Optional',
            'product_uom_qty' => $qty,
            'uom_name' => 'Units',
            'price_unit' => (float) $data['price_unit'],
            'old_price' => (float) $data['price_unit'],
            'discount' => 0,
            'tax_rate' => 0,
            'price_subtotal' => $sub,
            'price_tax' => 0,
            'price_total' => $sub,
        ]);
        $order->load('lines');
        $order->amount_untaxed = round((float) $order->lines->sum('price_subtotal'), 2);
        $order->amount_tax = round((float) $order->lines->sum('price_tax'), 2);
        $order->amount_total = round((float) $order->lines->sum('price_total'), 2);
        $order->save();

        return response()->json($this->serializeOrder($order->fresh(['partner', 'salesTeam', 'lines', 'messages']), true));
    }
}
