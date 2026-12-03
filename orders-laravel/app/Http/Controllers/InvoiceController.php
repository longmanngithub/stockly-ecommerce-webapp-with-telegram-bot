<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Invoice;
use App\Models\SaleOrder;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Invoice::with(['saleOrder', 'partner'])->latest('id');
        /** @var User|null $user */
        $user = $request->attributes->get('auth_user');
        if ($user && $user->role === UserRole::Customer) {
            $query->where('partner_id', (int) ($user->partner_id ?? 0));
        }
        if ($state = $request->query('state')) {
            $query->where('state', $state);
        }

        $perPage = min(100, max(5, (int) $request->query('per_page', 15)));
        $paginator = $query->paginate($perPage);

        $data = collect($paginator->items())->map(fn (Invoice $inv) => [
            'id' => $inv->id,
            'name' => $inv->name,
            'sale_order_id' => $inv->sale_order_id,
            'order_name' => $inv->saleOrder?->name,
            'partner_id' => $inv->partner_id,
            'partner_name' => $inv->partner?->name ?? 'Customer',
            'state' => $inv->state,
            'amount_untaxed' => $inv->amount_untaxed,
            'amount_tax' => $inv->amount_tax,
            'amount_total' => $inv->amount_total,
            'amount_paid' => $inv->amount_paid,
            'payment_method' => $inv->payment_method,
            'due_date' => $inv->due_date?->toDateString(),
            'paid_at' => $inv->paid_at?->toIso8601String(),
            'created_at' => $inv->created_at?->toIso8601String(),
        ]);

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
            ? SaleOrder::findOrFail((int) $idOrRef)
            : SaleOrder::where('name', strtoupper(trim($idOrRef)))->firstOrFail();

        if (!$order->state->isConfirmed()) {
            return response()->json(['error' => 'invalid_order_state', 'message' => 'Only confirmed orders can be invoiced.'], 422);
        }

        $nextNum = (Invoice::max('id') ?? 0) + 1;
        $inv = Invoice::create([
            'name' => sprintf('INV/%s/%05d', date('Y'), $nextNum),
            'sale_order_id' => $order->id,
            'partner_id' => $order->partner_id,
            'state' => 'draft',
            'amount_untaxed' => $order->amount_untaxed,
            'amount_tax' => $order->amount_tax,
            'amount_total' => $order->amount_total,
            'amount_paid' => 0,
            'due_date' => now()->addDays(14)->toDateString(),
        ]);

        AuditLogger::record('invoice.created', 'invoice', $inv->name, ['order' => $order->name], $request->attributes->get('auth_user'), $request);

        return response()->json($inv->load(['saleOrder', 'partner']), 201);
    }

    public function post(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::findOrFail($id);
        if ($inv->state !== 'draft') {
            return response()->json(['error' => 'invalid_state', 'message' => 'Only draft invoices can be posted.'], 422);
        }
        $inv->state = 'posted';
        $inv->save();
        AuditLogger::record('invoice.posted', 'invoice', $inv->name, [], $request->attributes->get('auth_user'), $request);
        return response()->json($inv);
    }

    public function pay(int $id, Request $request): JsonResponse
    {
        $inv = Invoice::findOrFail($id);
        if (!in_array($inv->state, ['draft', 'posted'], true)) {
            return response()->json(['error' => 'invalid_state', 'message' => 'Invoice cannot be paid in current state.'], 422);
        }
        $method = (string) $request->input('payment_method', 'card');
        $inv->state = 'paid';
        $inv->amount_paid = $inv->amount_total;
        $inv->payment_method = $method;
        $inv->paid_at = now();
        $inv->save();

        AuditLogger::record('invoice.paid', 'invoice', $inv->name, ['method' => $method], $request->attributes->get('auth_user'), $request);

        return response()->json($inv);
    }
}
