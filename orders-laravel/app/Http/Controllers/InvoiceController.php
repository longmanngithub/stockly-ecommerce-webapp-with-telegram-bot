<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\Journal;
use App\Models\Partner;
use App\Models\Payment;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\CrmService;
use App\Services\InventoryClient;
use App\Services\SmtpMailer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Invoice::with(['saleOrder', 'partner', 'journal'])->latest('id');
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if ($user && $user->role === UserRole::Customer) {
            $query->where('partner_id', (int) ($user->partner_id ?? 0));
        }
        if ($moveType = $request->query('move_type')) {
            $query->where('move_type', $moveType);
        }
        if ($state = $request->query('state')) {
            $query->where('state', $state);
        }
        if ($payState = $request->query('payment_state')) {
            $query->where('payment_state', $payState);
        }
        if ($search = trim((string) $request->query('search', ''))) {
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($search));
            $query->where(function ($q) use ($escaped) {
                $q->whereRaw('LOWER(name) LIKE ?', ["%{$escaped}%"])
                  ->orWhereRaw('LOWER(COALESCE(purchase_order_ref, \'\')) LIKE ?', ["%{$escaped}%"])
                  ->orWhereHas('saleOrder', fn ($oq) => $oq->whereRaw('LOWER(name) LIKE ?', ["%{$escaped}%"]))
                  ->orWhereHas('partner', fn ($pq) => $pq->whereRaw('LOWER(name) LIKE ?', ["%{$escaped}%"]));
            });
        }

        $perPage = min(100, max(5, (int) $request->query('per_page', 15)));
        $paginator = $query->paginate($perPage);

        $data = collect($paginator->items())->map(fn (Invoice $inv) => $this->serializeInvoice($inv));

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

    public function createFromOrder(string $idOrRef, Request $request): JsonResponse
    {
        $order = is_numeric($idOrRef)
            ? SaleOrder::with('lines')->findOrFail((int) $idOrRef)
            : SaleOrder::with('lines')->where('name', strtoupper(trim($idOrRef)))->firstOrFail();

        if (!$order->state->isConfirmed()) {
            return response()->json(['error' => 'invalid_order_state', 'message' => 'Only confirmed orders can be invoiced.'], 422);
        }

        $data = $request->validate([
            'invoice_type' => ['nullable', 'string', 'in:regular,down_payment_percent,down_payment_fixed'],
            'down_payment_value' => ['nullable', 'numeric', 'min:0.01'],
        ]);

        $type = $data['invoice_type'] ?? 'regular';
        $untaxed = $order->amount_untaxed;
        $tax = $order->amount_tax;
        $total = $order->amount_total;

        if ($type === 'down_payment_percent') {
            $pct = min(100, max(1, (float) ($data['down_payment_value'] ?? 30)));
            $untaxed = round($order->amount_untaxed * ($pct / 100), 2);
            $tax = round($order->amount_tax * ($pct / 100), 2);
            $total = round($untaxed + $tax, 2);
        } elseif ($type === 'down_payment_fixed') {
            $fixed = min($order->amount_total, (float) ($data['down_payment_value'] ?? 50));
            $untaxed = round($fixed, 2);
            $tax = 0.0;
            $total = round($fixed, 2);
        }

        $saleJournal = Journal::where('type', 'sale')->first();
        $nextNum = (Invoice::max('id') ?? 0) + 1;

        $inv = Invoice::create([
            'name' => sprintf('INV/%s/%05d', date('Y'), $nextNum),
            'move_type' => 'out_invoice',
            'sale_order_id' => $order->id,
            'partner_id' => $order->partner_id,
            'journal_id' => $saleJournal?->id,
            'payment_term_id' => $order->payment_term_id,
            'state' => 'draft',
            'payment_state' => 'not_paid',
            'currency' => $order->currency ?? 'USD',
            'three_way_match' => 'na',
            'amount_untaxed' => $untaxed,
            'amount_tax' => $tax,
            'amount_total' => $total,
            'amount_paid' => 0,
            'lines' => $order->lines->map(fn ($l) => [
                'sku' => $l->sku,
                'name' => $l->product_name,
                'quantity' => $l->product_uom_qty,
                'price_unit' => $l->price_unit,
                'subtotal' => $type === 'regular' ? $l->price_subtotal : $untaxed,
            ])->all(),
            'due_date' => now()->addDays(14)->toDateString(),
        ]);

        if ($type === 'regular') {
            $order->invoice_status = 'invoiced';
            $order->save();
            foreach ($order->lines as $l) {
                $l->qty_invoiced = $l->product_uom_qty;
                $l->save();
            }
        }

        AuditLogger::record('invoice.created', 'invoice', $inv->name, ['order' => $order->name, 'type' => $type], $request->attributes->get('auth_user'), $request);
        CrmService::syncOrderLifecycle(
            $order,
            'Invoice Created',
            "Invoice {$inv->name} (\$" . number_format((float) $inv->amount_total, 2) . " {$inv->currency}) created for order {$order->name}."
        );

        return response()->json($this->serializeInvoice($inv->load(['saleOrder', 'partner', 'journal'])), 201);
    }

    public function createBill(Request $request, InventoryClient $inventory): JsonResponse
    {
        $data = $request->validate([
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'supplier_name' => ['nullable', 'string', 'max:120'],
            'purchase_order_id' => ['nullable', 'integer', 'min:1'],
            'purchase_order_ref' => ['nullable', 'string', 'max:48'],
            'amount_untaxed' => ['required', 'numeric', 'min:0'],
            'amount_tax' => ['nullable', 'numeric', 'min:0'],
            'ordered_qty' => ['nullable', 'numeric', 'min:0'],
            'received_qty' => ['nullable', 'numeric', 'min:0'],
            'billed_qty' => ['nullable', 'numeric', 'min:0'],
            'due_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'lines' => ['nullable', 'array'],
        ]);

        $partnerId = $data['partner_id'] ?? null;
        if (!$partnerId) {
            $partner = Partner::firstOrCreate(
                ['name' => $data['supplier_name'] ?? 'Vendor Partner'],
                ['email' => strtolower(preg_replace('/[^a-z0-9]/i', '', $data['supplier_name'] ?? 'vendor')) . '@vendor.stockly.local', 'partner_type' => 'vendor', 'is_company' => true]
            );
            $partnerId = $partner->id;
        }

        $threeWay = 'na';
        if (isset($data['ordered_qty'], $data['received_qty'], $data['billed_qty'])) {
            $ord = (float) $data['ordered_qty'];
            $rec = (float) $data['received_qty'];
            $bil = (float) $data['billed_qty'];
            if ($bil > $rec + 0.001) {
                $threeWay = 'exception';
            } elseif ($rec + 0.001 < $ord) {
                $threeWay = 'partial';
            } else {
                $threeWay = 'matched';
            }
        }

        $tax = (float) ($data['amount_tax'] ?? 0);
        $untaxed = (float) $data['amount_untaxed'];
        $purchaseJournal = Journal::where('type', 'purchase')->first();
        $nextNum = (Invoice::max('id') ?? 0) + 1;

        $bill = Invoice::create([
            'name' => sprintf('BILL/%s/%05d', date('Y'), $nextNum),
            'move_type' => 'in_invoice',
            'sale_order_id' => null,
            'purchase_order_id' => $data['purchase_order_id'] ?? null,
            'purchase_order_ref' => $data['purchase_order_ref'] ?? null,
            'partner_id' => $partnerId,
            'journal_id' => $purchaseJournal?->id,
            'state' => 'draft',
            'payment_state' => 'not_paid',
            'currency' => 'USD',
            'three_way_match' => $threeWay,
            'amount_untaxed' => round($untaxed, 2),
            'amount_tax' => round($tax, 2),
            'amount_total' => round($untaxed + $tax, 2),
            'amount_paid' => 0,
            'lines' => $data['lines'] ?? [],
            'notes' => $data['notes'] ?? null,
            'due_date' => $data['due_date'] ?? now()->addDays(30)->toDateString(),
        ]);

        if (!empty($data['purchase_order_id'])) {
            $inventory->markPurchaseOrderBilled((int) $data['purchase_order_id'], $request->attributes->get('request_id'));
        }

        AuditLogger::record('bill.created', 'invoice', $bill->name, ['po' => $bill->purchase_order_ref, 'three_way_match' => $threeWay], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeInvoice($bill->load(['partner', 'journal'])), 201);
    }

    public function createCreditNote(int $id, Request $request): JsonResponse
    {
        $orig = Invoice::findOrFail($id);
        if ($orig->state === 'cancel') {
            return response()->json(['error' => 'invalid_state', 'message' => 'Cancelled entries cannot be reversed.'], 422);
        }
        $refundType = str_starts_with($orig->move_type ?? 'out_invoice', 'in_') ? 'in_refund' : 'out_refund';
        $prefix = $refundType === 'in_refund' ? 'RBILL' : 'RINV';
        $nextNum = (Invoice::max('id') ?? 0) + 1;

        $credit = Invoice::create([
            'name' => sprintf('%s/%s/%05d', $prefix, date('Y'), $nextNum),
            'move_type' => $refundType,
            'sale_order_id' => $orig->sale_order_id,
            'purchase_order_id' => $orig->purchase_order_id,
            'purchase_order_ref' => $orig->purchase_order_ref,
            'partner_id' => $orig->partner_id,
            'journal_id' => $orig->journal_id,
            'state' => 'posted',
            'payment_state' => 'paid',
            'currency' => $orig->currency ?? 'USD',
            'three_way_match' => 'na',
            'reversed_entry_id' => $orig->id,
            'amount_untaxed' => $orig->amount_untaxed,
            'amount_tax' => $orig->amount_tax,
            'amount_total' => $orig->amount_total,
            'amount_paid' => $orig->amount_total,
            'notes' => 'Credit note reversal for ' . $orig->name,
            'due_date' => now()->toDateString(),
            'paid_at' => now(),
        ]);

        $orig->payment_state = 'reversed';
        $orig->save();

        if ($orig->saleOrder) {
            CrmService::syncOrderLifecycle(
                $orig->saleOrder,
                'Credit Note Issued',
                "Credit note {$credit->name} issued against {$orig->name} (\$" . number_format((float) $credit->amount_total, 2) . ")."
            );
        }

        AuditLogger::record('invoice.credit_note', 'invoice', $credit->name, ['reversed' => $orig->name], $request->attributes->get('auth_user'), $request);

        return response()->json($this->serializeInvoice($credit->load(['saleOrder', 'partner', 'journal'])), 201);
    }

    public function post(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::with('partner')->findOrFail($id);
        if ($inv->state !== 'draft') {
            return response()->json(['error' => 'invalid_state', 'message' => 'Only draft entries can be posted.'], 422);
        }
        $inv->state = 'posted';
        $inv->save();
        AuditLogger::record('invoice.posted', 'invoice', $inv->name, [], $request->attributes->get('auth_user'), $request);
        if (($inv->move_type ?? 'out_invoice') === 'out_invoice' && !empty($inv->partner?->email)) {
            $this->dispatchInvoiceEmail($inv, false);
        }
        return response()->json($this->serializeInvoice($inv->load(['saleOrder', 'partner', 'journal'])));
    }

    public function send(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::with('partner')->findOrFail($id);
        if ($inv->state === 'cancel') {
            return response()->json(['error' => 'invalid_state', 'message' => 'Cancelled invoices cannot be emailed.'], 422);
        }
        $email = trim((string) ($inv->partner?->email ?? ''));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return response()->json(['error' => 'missing_email', 'message' => 'Customer does not have a valid email address.'], 422);
        }
        $msg = $this->dispatchInvoiceEmail($inv, $inv->payment_state === 'paid');
        AuditLogger::record('invoice.emailed', 'invoice', $inv->name, ['recipient' => $email, 'status' => $msg->status], $request->attributes->get('auth_user'), $request);
        return response()->json(['sent' => true, 'status' => $msg->status, 'recipient' => $email]);
    }

    public function pay(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::with('partner')->findOrFail($id);
        if (!in_array($inv->state, ['draft', 'posted'], true)) {
            return response()->json(['error' => 'invalid_state', 'message' => 'Entry cannot be paid in current state.'], 422);
        }
        $method = (string) $request->input('payment_method', 'card');
        $inv->state = 'paid';
        $inv->payment_state = 'paid';
        $inv->amount_paid = $inv->amount_total;
        $inv->payment_method = $method;
        $inv->paid_at = now();
        $inv->save();

        if ($inv->saleOrder) {
            CrmService::syncOrderLifecycle(
                $inv->saleOrder,
                'Invoice Paid',
                "Invoice {$inv->name} paid in full (\$" . number_format((float) $inv->amount_total, 2) . " via {$method}).",
                true
            );
        }

        AuditLogger::record('invoice.paid', 'invoice', $inv->name, ['method' => $method], $request->attributes->get('auth_user'), $request);
        if (($inv->move_type ?? 'out_invoice') === 'out_invoice' && !empty($inv->partner?->email)) {
            $this->dispatchInvoiceEmail($inv, true);
        }

        return response()->json($this->serializeInvoice($inv->load(['saleOrder', 'partner', 'journal'])));
    }

    private function dispatchInvoiceEmail(Invoice $inv, bool $paidReceipt): \App\Models\MailMessage
    {
        $customerName = $inv->partner?->name ?? 'Customer';
        $due = $inv->due_date ? $inv->due_date->toDateString() : 'Upon receipt';
        $subject = $paidReceipt
            ? "Invoice Paid Receipt: {$inv->name}"
            : "Invoice Ready: {$inv->name}";
        $statusLine = $paidReceipt
            ? "Status: Paid in full (\$" . number_format((float) $inv->amount_paid, 2) . " {$inv->currency})"
            : "Amount Due: \$" . number_format((float) max(0, $inv->amount_total - $inv->amount_paid), 2) . " {$inv->currency}\nDue Date: {$due}";
        $body = "Hello {$customerName},\n\nInvoice: {$inv->name}\nTotal: \$" . number_format((float) $inv->amount_total, 2) . " {$inv->currency}\n{$statusLine}\n\nThank you for your business with Stockly.";

        return SmtpMailer::send(
            (string) $inv->partner?->email,
            $subject,
            $body,
            'account.move',
            $inv->id,
        );
    }

    public function payments(Request $request): JsonResponse
    {
        $rows = Payment::with(['invoice', 'partner', 'journal'])->latest('id')->limit(200)->get();
        return response()->json(['data' => $rows]);
    }

    public function registerPayment(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::findOrFail($id);
        if ($inv->state === 'cancel') {
            return response()->json(['error' => 'invalid_state', 'message' => 'Cancelled entries cannot receive payments.'], 422);
        }
        $remaining = max(0, round($inv->amount_total - $inv->amount_paid, 2));
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'journal_id' => ['nullable', 'integer', 'exists:journals,id'],
            'payment_method' => ['nullable', 'string', 'max:40'],
            'payment_date' => ['nullable', 'date'],
            'memo' => ['nullable', 'string', 'max:160'],
        ]);

        $amt = min($remaining > 0 ? $remaining : (float) $data['amount'], (float) $data['amount']);
        $isVendor = str_starts_with($inv->move_type ?? 'out_invoice', 'in_');

        $payment = DB::transaction(function () use ($inv, $data, $amt, $isVendor) {
            if ($inv->state === 'draft') {
                $inv->state = 'posted';
            }
            $bankJournal = !empty($data['journal_id']) ? Journal::find((int) $data['journal_id']) : Journal::where('type', 'bank')->first();
            $nextPay = (Payment::max('id') ?? 0) + 1;
            $p = Payment::create([
                'name' => sprintf('PAY/%s/%05d', date('Y'), $nextPay),
                'invoice_id' => $inv->id,
                'partner_id' => $inv->partner_id,
                'journal_id' => $bankJournal?->id,
                'payment_type' => $isVendor ? 'outbound' : 'inbound',
                'payment_method' => $data['payment_method'] ?? 'bank_transfer',
                'amount' => round($amt, 2),
                'currency' => $inv->currency ?? 'USD',
                'payment_date' => $data['payment_date'] ?? now()->toDateString(),
                'memo' => $data['memo'] ?? $inv->name,
                'state' => 'posted',
            ]);

            $inv->amount_paid = round($inv->amount_paid + $amt, 2);
            $inv->payment_method = $p->payment_method;
            if ($inv->amount_paid + 0.005 >= $inv->amount_total) {
                $inv->payment_state = 'paid';
                $inv->state = 'paid';
                $inv->paid_at = now();
            } else {
                $inv->payment_state = 'partial';
            }
            $inv->save();
            return $p;
        });

        $inv->load('saleOrder');
        if ($inv->saleOrder) {
            CrmService::syncOrderLifecycle(
                $inv->saleOrder,
                $inv->payment_state === 'paid' ? 'Invoice Paid' : 'Partial Payment Received',
                "Payment {$payment->name} (\$" . number_format($amt, 2) . ") applied to {$inv->name}.",
                true
            );
        }

        AuditLogger::record('payment.registered', 'invoice', $inv->name, ['payment' => $payment->name, 'amount' => $amt], $request->attributes->get('auth_user'), $request);

        return response()->json([
            'payment' => $payment->load(['partner', 'journal']),
            'invoice' => $this->serializeInvoice($inv->fresh(['saleOrder', 'partner', 'journal'])),
        ], 201);
    }

    private function serializeInvoice(Invoice $inv): array
    {
        return [
            'id' => $inv->id,
            'name' => $inv->name,
            'move_type' => $inv->move_type ?? 'out_invoice',
            'sale_order_id' => $inv->sale_order_id,
            'order_name' => $inv->saleOrder?->name,
            'purchase_order_id' => $inv->purchase_order_id,
            'purchase_order_ref' => $inv->purchase_order_ref,
            'partner_id' => $inv->partner_id,
            'partner_name' => $inv->partner?->name ?? 'Partner',
            'journal_id' => $inv->journal_id,
            'journal_name' => $inv->journal?->name,
            'state' => $inv->state,
            'payment_state' => $inv->payment_state ?? ($inv->state === 'paid' ? 'paid' : 'not_paid'),
            'currency' => $inv->currency ?? 'USD',
            'amount_untaxed' => $inv->amount_untaxed,
            'amount_tax' => $inv->amount_tax,
            'amount_total' => $inv->amount_total,
            'amount_paid' => $inv->amount_paid,
            'amount_residual' => max(0, round($inv->amount_total - $inv->amount_paid, 2)),
            'payment_method' => $inv->payment_method,
            'three_way_match' => $inv->three_way_match ?? 'na',
            'reversed_entry_id' => $inv->reversed_entry_id,
            'lines' => $inv->lines ?? [],
            'notes' => $inv->notes,
            'due_date' => $inv->due_date?->toDateString(),
            'paid_at' => $inv->paid_at?->toIso8601String(),
            'created_at' => $inv->created_at?->toIso8601String(),
        ];
    }
}
