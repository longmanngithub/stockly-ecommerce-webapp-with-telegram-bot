<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\StoreOrderRequest;
use App\Models\SaleOrder;
use App\Models\User;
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

        // Customer BOLA/IDOR isolation: customers only ever see their own partner's orders
        if (!$isInternal && $authUser && $authUser->role === UserRole::Customer) {
            $query->where('partner_id', (int) ($authUser->partner_id ?? 0));
        } elseif ($partnerId = $request->query('partner_id')) {
            $query->where('partner_id', (int) $partnerId);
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

        $perPageRaw = $request->query('per_page');
        if ($perPageRaw === 'all') {
            $orders = $query->limit(500)->get();
            return response()->json([
                'data' => $orders->map(fn (SaleOrder $o) => $this->serializeOrder($o)),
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
        $data = collect($paginator->items())->map(fn (SaleOrder $o) => $this->serializeOrder($o));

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

        // If authenticated as customer, bind order to their own partner_id
        if (!$isInternal && $authUser && $authUser->role === UserRole::Customer && $authUser->partner_id) {
            $payload['partner_id'] = $authUser->partner_id;
        }

        $order = $svc->place(
            $payload,
            $request->header('Idempotency-Key'),
            $request->attributes->get('request_id')
        );

        return response()->json($this->serializeOrder($order), 201);
    }

    public function show(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        if (!$this->canAccessOrder($request, $order)) {
            return response()->json(['error' => 'forbidden', 'message' => 'You cannot view another customer’s order.'], 403);
        }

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
        $order = $this->findOrder($idOrRef);
        if (!$this->canAccessOrder($request, $order)) {
            return response()->json(['error' => 'forbidden', 'message' => 'You cannot cancel another customer’s order.'], 403);
        }

        $updated = $svc->cancel(
            $order,
            $request->input('reason'),
            $request->attributes->get('request_id')
        );

        return response()->json($this->serializeOrder($updated, includeMessages: true));
    }

    public function lock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), true), true));
    }

    public function unlock(string $idOrRef, OrderService $svc): JsonResponse
    {
        return response()->json($this->serializeOrder($svc->setLock($this->findOrder($idOrRef), false), true));
    }

    private function canAccessOrder(Request $request, SaleOrder $order): bool
    {
        if ($request->attributes->get('is_internal_service') === true) {
            return true;
        }
        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        if (!$authUser) {
            return false;
        }
        if ($authUser->role !== UserRole::Customer) {
            return true;
        }

        return (int) $order->partner_id === (int) $authUser->partner_id;
    }

    private function findOrder(string $idOrRef): SaleOrder
    {
        $query = SaleOrder::with(['partner', 'salesTeam', 'lines', 'messages']);
        if (is_numeric($idOrRef)) {
            return $query->findOrFail((int) $idOrRef);
        }

        return $query->where('name', strtoupper(trim($idOrRef)))->firstOrFail();
    }

    private function serializeOrder(SaleOrder $order, bool $includeMessages = false): array
    {
        $order->loadMissing('salesTeam');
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
            'state' => $order->state->value,
            'status' => $order->state->isConfirmed() ? 'confirmed' : $order->state->value,
            'locked' => $order->locked,
            'delivery_status' => $order->delivery_status->value,
            'invoicing_policy' => $order->invoicing_policy ?? 'ordered',
            'invoice_status' => $order->invoice_status ?? ($order->state->isConfirmed() ? 'to_invoice' : 'nothing'),
            'pricelist_id' => $order->pricelist_id,
            'payment_terms' => $order->payment_terms ?? 'immediate',
            'payment_term_id' => $order->payment_term_id,
            'fiscal_position_id' => $order->fiscal_position_id,
            'validity_date' => $order->validity_date?->toDateString(),
            'currency' => $order->currency,
            'amount_untaxed' => $order->amount_untaxed,
            'amount_tax' => $order->amount_tax,
            'amount_total' => $order->amount_total,
            'margin_total' => $order->margin_total ?? 0,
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
            'partner' => $order->partner,
            'lines' => $order->lines->values(),
        ];

        if ($includeMessages) {
            $payload['messages'] = $order->messages->values();
        }

        return $payload;
    }

    public function sendQuotation(string $idOrRef, Request $request): JsonResponse
    {
        $order = $this->findOrder($idOrRef);
        if ($order->state !== \App\Enums\OrderStatus::Draft && $order->state !== \App\Enums\OrderStatus::Sent) {
            return response()->json(['error' => 'invalid_state', 'message' => 'Only draft quotations can be sent.'], 422);
        }
        $order->state = \App\Enums\OrderStatus::Sent;
        if (!$order->validity_date) {
            $order->validity_date = now()->addDays(14)->toDateString();
        }
        $order->save();

        \App\Models\MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'email',
            'recipient' => $order->partner?->email ?? 'customer',
            'subject' => "Quotation {$order->name} Sent",
            'body' => "Quotation {$order->name} totaling \${$order->amount_total} was emailed to {$order->partner?->name}. Valid until {$order->validity_date?->toDateString()}.",
            'status' => 'sent',
        ]);
        \App\Services\AuditLogger::record('order.quotation_sent', 'sale_order', $order->name, [], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeOrder($order->fresh(['partner', 'lines', 'messages']), includeMessages: true));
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
