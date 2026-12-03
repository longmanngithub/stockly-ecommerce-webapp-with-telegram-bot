<?php

namespace Tests\Feature;

use App\Models\Partner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class QuotationInvoiceAndActivityTest extends TestCase
{
    use RefreshDatabase;

    public function test_quotation_send_invoice_pay_and_activity_lifecycle(): void
    {
        $this->seed();
        Partner::firstOrCreate(
            ['email' => 'buyer@studio.jp'],
            ['name' => 'Studio Buyer', 'country_code' => 'JP', 'segment' => 'men']
        );

        Http::fake([
            '*/products/*' => Http::response([
                'sku' => 'SKU-1',
                'name' => 'Jacquemus Largo',
                'price' => 108.30,
                'old_price' => 114.00,
                'category_name' => 'T-shirts',
                'free_qty' => 50,
            ], 200),
            '*/api/v1/products/*/price*' => Http::response([
                'sku' => 'SKU-1',
                'unit_price' => 108.30,
                'discount_pct' => 0,
            ], 200),
            '*/api/v1/stock/reservations' => Http::response([
                'id' => 11,
                'name' => 'WH/OUT/00011',
                'state' => 'assigned',
            ], 201),
        ]);

        $token = $this->postJson('/api/auth/login', [
            'email' => 'admin@stockly.io',
            'password' => 'stockly-admin-2026',
        ])->assertStatus(200)->json('token');

        // Create draft quotation
        $order = $this->withToken($token)->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 2,
            'auto_confirm' => false,
            'source' => 'web',
        ])->assertStatus(201);
        $orderRef = $order->json('name');

        // Send quotation -> state = sent
        $this->withToken($token)->postJson("/api/orders/{$orderRef}/send-quotation")
            ->assertStatus(200)
            ->assertJsonPath('state', 'sent');

        // Confirm quotation -> state = sale
        $this->withToken($token)->postJson("/api/orders/{$orderRef}/confirm")
            ->assertStatus(200)
            ->assertJsonPath('state', 'sale');

        // Generate invoice -> draft -> post -> pay
        $inv = $this->withToken($token)->postJson("/api/orders/{$orderRef}/invoice")
            ->assertStatus(201)
            ->assertJsonPath('state', 'draft');
        $invId = $inv->json('id');

        $this->withToken($token)->postJson("/api/invoices/{$invId}/post")
            ->assertStatus(200)
            ->assertJsonPath('state', 'posted');

        $this->withToken($token)->postJson("/api/invoices/{$invId}/pay", ['payment_method' => 'wire'])
            ->assertStatus(200)
            ->assertJsonPath('state', 'paid');

        // Create and complete scheduled activity
        $act = $this->withToken($token)->postJson('/api/activities', [
            'res_model' => 'sale.order',
            'res_id' => $orderRef,
            'activity_type' => 'call',
            'summary' => 'Confirm freight carrier booking',
        ])->assertStatus(201);

        $this->withToken($token)->patchJson('/api/activities/' . $act->json('id') . '/complete')
            ->assertStatus(200)
            ->assertJsonPath('state', 'done');
    }
}
