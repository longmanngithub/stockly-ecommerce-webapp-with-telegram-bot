<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\QuotationTemplate;
use App\Models\SalesTeam;
use App\Models\Tax;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class FullSalesAccountingAndDepsTest extends TestCase
{
    use RefreshDatabase;

    private function adminToken(): string
    {
        return (string) $this->postJson('/api/auth/login', [
            'email' => 'superadmin@stockly.io',
            'password' => 'stockly-superadmin-2026',
        ])->assertOk()->json('token');
    }

    public function test_sales_quote_template_accept_down_payment_partial_payment_credit_note_and_bills(): void
    {
        $this->seed(DatabaseSeeder::class);
        Http::fake([
            '*/products/*' => Http::response(['sku' => 'SKU-1', 'name' => 'Shirt', 'price' => 100.0, 'standard_price' => 45.0, 'list_price' => 100.0, 'old_price' => 110.0], 200),
            '*/api/v1/products/*/price*' => Http::response(['unit_price' => 100.0, 'discount_pct' => 0.0], 200),
            '*/api/v1/stock/reservations' => Http::response(['id' => 11, 'name' => 'WH/OUT/00011'], 201),
            '*/api/v1/purchase-orders/*/mark-billed' => Http::response(['id' => 1, 'invoice_status' => 'invoiced'], 200),
        ]);

        $token = $this->adminToken();
        $headers = ['Authorization' => "Bearer {$token}"];

        // 1. Contacts CRUD
        $partnerRes = $this->postJson('/api/partners', [
            'name' => 'Nordic Atelier GmbH',
            'email' => 'buyer@nordic.de',
            'partner_type' => 'customer',
            'country_code' => 'DE',
            'vat' => 'DE29910021',
            'credit_limit' => 25000,
        ], $headers)->assertCreated();
        $partnerId = (int) $partnerRes->json('id');

        $this->patchJson("/api/partners/{$partnerId}", ['city' => 'Berlin'], $headers)
            ->assertOk()
            ->assertJsonPath('city', 'Berlin');

        // 2. Draft quote from template + tax + accept + down payment
        $tpl = QuotationTemplate::firstOrFail();
        $team = SalesTeam::firstOrFail();
        $tax = Tax::where('amount', '>', 0)->firstOrFail();

        $quoteRes = $this->postJson('/api/orders', [
            'partner_id' => $partnerId,
            'template_id' => $tpl->id,
            'sales_team_id' => $team->id,
            'auto_confirm' => false,
            'lines' => [
                ['sku' => 'SKU-1', 'quantity' => 2, 'tax_id' => $tax->id, 'uom_name' => 'Units'],
            ],
        ], $headers)->assertCreated();

        $orderId = (int) $quoteRes->json('id');
        $this->assertEquals('draft', $quoteRes->json('state'));
        $this->assertGreaterThan(0, $quoteRes->json('amount_tax'));
        $this->assertGreaterThan(0, $quoteRes->json('margin_total'));

        // Digital Accept confirms quotation & records signature
        $this->postJson("/api/orders/{$orderId}/accept", ['signed_by' => 'Lukas Weber'], $headers)
            ->assertOk()
            ->assertJsonPath('state', 'sale')
            ->assertJsonPath('signed_by', 'Lukas Weber');

        // Down payment invoice (50%)
        $invRes = $this->postJson("/api/orders/{$orderId}/invoice", [
            'invoice_type' => 'down_payment_percent',
            'down_payment_value' => 50,
        ], $headers)->assertCreated();
        $invId = (int) $invRes->json('id');

        $this->postJson("/api/invoices/{$invId}/post", [], $headers)->assertOk();

        // Register partial payment then remaining payment
        $invTotal = (float) $invRes->json('amount_total');
        $half = round($invTotal / 2, 2);
        $this->postJson("/api/invoices/{$invId}/payments", ['amount' => $half], $headers)
            ->assertCreated()
            ->assertJsonPath('invoice.payment_state', 'partial');

        $this->postJson("/api/invoices/{$invId}/payments", ['amount' => round($invTotal - $half, 2)], $headers)
            ->assertCreated()
            ->assertJsonPath('invoice.payment_state', 'paid')
            ->assertJsonPath('invoice.state', 'paid');

        // Credit note reversal
        $this->postJson("/api/invoices/{$invId}/credit-note", [], $headers)
            ->assertCreated()
            ->assertJsonPath('move_type', 'out_refund')
            ->assertJsonPath('reversed_entry_id', $invId);

        // 3. Vendor Bill with 3-way match
        $this->postJson('/api/bills', [
            'supplier_name' => 'London Industrial Assembly',
            'purchase_order_id' => 1,
            'purchase_order_ref' => 'PO00001',
            'amount_untaxed' => 500,
            'amount_tax' => 50,
            'ordered_qty' => 10,
            'received_qty' => 10,
            'billed_qty' => 10,
        ], $headers)
            ->assertCreated()
            ->assertJsonPath('move_type', 'in_invoice')
            ->assertJsonPath('three_way_match', 'matched');
    }
}
