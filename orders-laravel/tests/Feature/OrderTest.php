<?php

namespace Tests\Feature;

use App\Jobs\SendOrderConfirmationEmail;
use App\Jobs\SendTelegramNotificationJob;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class OrderTest extends TestCase
{
    use RefreshDatabase;

    public function test_order_is_rejected_when_out_of_stock(): void
    {
        Http::fake([
            '*/products/SKU-1' => Http::response(['sku' => 'SKU-1', 'name' => 'Jacquemus Largo', 'price' => 108.30], 200),
            '*/api/v1/products/SKU-1/price*' => Http::response(['unit_price' => 108.30, 'discount_pct' => 5], 200),
            '*/products/SKU-1/reserve' => Http::response(['error' => 'insufficient stock'], 409),
        ]);

        $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 5,
        ])->assertStatus(422)
          ->assertJsonPath('error', 'out_of_stock');

        $this->assertDatabaseCount('sale_orders', 0);
    }

    public function test_order_is_saved_when_stock_is_reserved(): void
    {
        Queue::fake();
        Http::fake([
            '*/products/SKU-1' => Http::response(['sku' => 'SKU-1', 'name' => 'Jacquemus Largo', 'category_name' => 'T-shirts', 'price' => 108.30, 'old_price' => 114.00], 200),
            '*/api/v1/products/SKU-1/price*' => Http::response(['unit_price' => 108.30, 'discount_pct' => 5], 200),
            '*/products/SKU-1/reserve' => Http::response(['reserved' => true, 'picking' => ['id' => 10, 'name' => 'WH/OUT/00010']], 200),
        ]);

        $res = $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 2,
        ])->assertCreated();

        $res->assertJsonPath('name', 'SO00001');
        $res->assertJsonPath('state', 'sale');
        $res->assertJsonPath('amount_total', 216.6);

        $this->assertDatabaseHas('sale_orders', ['name' => 'SO00001', 'state' => 'sale']);
        $this->assertDatabaseHas('sale_order_lines', ['sku' => 'SKU-1', 'product_uom_qty' => 2]);

        Queue::assertPushed(SendOrderConfirmationEmail::class);
        Queue::assertPushed(SendTelegramNotificationJob::class);
    }

    public function test_idempotency_key_prevents_duplicate_orders(): void
    {
        Queue::fake();
        Http::fake([
            '*' => Http::response(['reserved' => true, 'price' => 100, 'unit_price' => 100], 200),
        ]);

        $first = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Idempotency-Key' => 'req-unique-001',
        ])->assertCreated();

        $second = $this->postJson('/api/orders', ['sku' => 'SKU-1', 'quantity' => 1], [
            'Idempotency-Key' => 'req-unique-001',
        ])->assertCreated();

        $this->assertSame($first->json('name'), $second->json('name'));
        $this->assertDatabaseCount('sale_orders', 1);
    }

    public function test_validation_returns_422_on_invalid_quantity(): void
    {
        $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 0,
        ])->assertStatus(422);
    }
}
