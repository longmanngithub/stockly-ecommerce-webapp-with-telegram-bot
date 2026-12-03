<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Jobs\SendTelegramNotificationJob;
use App\Models\Partner;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class OrderCancellationTest extends TestCase
{
    use RefreshDatabase;

    private function adminHeaders(): array
    {
        $partner = Partner::create(['name' => 'Admin Partner', 'email' => 'admin@stockly.io', 'country_code' => 'US']);
        User::create([
            'name' => 'Admin User',
            'email' => 'admin@stockly.io',
            'password' => 'secret1234',
            'role' => UserRole::Admin,
            'partner_id' => $partner->id,
        ]);

        $login = $this->postJson('/api/auth/login', [
            'email' => 'admin@stockly.io',
            'password' => 'secret1234',
        ])->assertOk();

        return ['Authorization' => 'Bearer ' . $login->json('token')];
    }

    public function test_cancel_order_releases_stock_and_notifies_admin(): void
    {
        $headers = $this->adminHeaders();
        Queue::fake();
        Http::fake([
            '*/products/SKU-2' => Http::response(['sku' => 'SKU-2', 'name' => 'Aries x Umbro Centenary', 'price' => 129.60], 200),
            '*/api/v1/products/SKU-2/price*' => Http::response(['unit_price' => 129.60, 'discount_pct' => 8], 200),
            '*/products/SKU-2/reserve' => Http::response(['reserved' => true, 'picking' => ['id' => 12, 'name' => 'WH/OUT/00012']], 200),
            '*/api/v1/stock/reservations/SO00001/release' => Http::response(['state' => 'cancel'], 200),
        ]);

        $created = $this->postJson('/api/orders', [
            'sku' => 'SKU-2',
            'quantity' => 3,
            'telegram_chat_id' => '99887766',
        ], $headers)->assertCreated();

        $orderRef = $created->json('name');

        $cancelled = $this->postJson("/api/orders/{$orderRef}/cancel", [
            'reason' => 'Customer changed size',
        ], $headers)->assertOk();

        $cancelled->assertJsonPath('state', 'cancel');
        $this->assertDatabaseHas('sale_orders', ['name' => 'SO00001', 'state' => 'cancel']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'order.cancelled', 'target_id' => 'SO00001']);

        Http::assertSent(fn ($req) => str_contains($req->url(), '/api/v1/stock/reservations/SO00001/release'));
        Queue::assertPushed(SendTelegramNotificationJob::class);
    }

    public function test_locked_order_cannot_be_cancelled(): void
    {
        $headers = $this->adminHeaders();
        Queue::fake();
        Http::fake([
            '*' => Http::response(['reserved' => true, 'price' => 100, 'unit_price' => 100], 200),
        ]);

        $created = $this->postJson('/api/orders', [
            'sku' => 'SKU-1',
            'quantity' => 1,
        ], $headers)->assertCreated();

        $orderRef = $created->json('name');
        $this->postJson("/api/orders/{$orderRef}/lock", [], $headers)->assertOk();

        $this->postJson("/api/orders/{$orderRef}/cancel", [], $headers)
            ->assertStatus(409)
            ->assertJsonPath('error', 'order_locked');
    }
}
