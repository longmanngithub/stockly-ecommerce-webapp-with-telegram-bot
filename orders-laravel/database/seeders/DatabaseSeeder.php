<?php

namespace Database\Seeders;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\MailMessage;
use App\Models\Partner;
use App\Models\Permission;
use App\Models\PlatformSetting;
use App\Models\QuotationTemplate;
use App\Models\Role;
use App\Models\SaleOrder;
use App\Models\ScheduledJob;
use App\Models\Sequence;
use App\Models\User;
use App\Services\RbacCatalog;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Idempotent RBAC permissions & system roles seeding
        $permMap = [];
        foreach (RbacCatalog::PERMISSIONS as $p) {
            $permModel = Permission::firstOrCreate(['key' => $p['key']], $p);
            $permMap[$p['key']] = $permModel->id;
        }
        foreach (RbacCatalog::roleDefaults() as $slug => $cfg) {
            $role = Role::firstOrCreate(
                ['slug' => $slug],
                ['name' => $cfg['name'], 'description' => $cfg['description'], 'is_system' => true]
            );
            $role->permissions()->syncWithoutDetaching(array_values(array_intersect_key($permMap, array_flip($cfg['permissions']))));
        }

        // Default Platform Settings & Scheduled Jobs
        PlatformSetting::current();
        foreach ([
            ['code' => 'auto_replenish', 'name' => 'Auto-Replenishment Orderpoints Scanner', 'interval_minutes' => 60],
            ['code' => 'expire_quotations', 'name' => 'Expire Overdue Draft Quotations', 'interval_minutes' => 1440],
            ['code' => 'sync_analytics', 'name' => 'Sync Orders to Reporting Warehouse', 'interval_minutes' => 15],
            ['code' => 'cleanup_tokens', 'name' => 'Purge Expired Auth Tokens & Login Codes', 'interval_minutes' => 720],
        ] as $job) {
            ScheduledJob::firstOrCreate(['code' => $job['code']], $job);
        }

        // Sample Quotation Template
        if (QuotationTemplate::count() === 0) {
            $tpl = QuotationTemplate::create([
                'name' => 'Retail Seasonal Capsule Starter',
                'note' => 'Net 14 days seasonal assortment bundle',
                'validity_days' => 14,
                'active' => true,
            ]);
            $tpl->lines()->create(['sku' => 'SKU-1', 'product_name' => 'Jacquemus Largo', 'quantity' => 5, 'price_unit' => 108.30]);
            $tpl->lines()->create(['sku' => 'SKU-5', 'product_name' => 'Nothing Tech Shell', 'quantity' => 3, 'price_unit' => 210.00]);
        }

        $elenaPartner = Partner::where('email', 'elena@atelier.us')->first();
        User::firstOrCreate(
            ['email' => 'superadmin@stockly.io'],
            [
                'name' => 'Platform Super Admin',
                'password' => 'stockly-superadmin-2026',
                'role' => UserRole::SuperAdmin,
                'is_active' => true,
            ]
        );
        User::firstOrCreate(
            ['email' => 'admin@stockly.io'],
            [
                'name' => 'Stockly Admin',
                'password' => 'stockly-admin-2026',
                'role' => UserRole::Admin,
                'partner_id' => $elenaPartner?->id,
                'is_active' => true,
            ]
        );
        if ($elenaPartner) {
            User::firstOrCreate(
                ['email' => 'elena@atelier.us'],
                [
                    'name' => 'Elena Vance',
                    'password' => 'stockly-customer-2026',
                    'role' => UserRole::Customer,
                    'partner_id' => $elenaPartner->id,
                    'is_active' => true,
                ]
            );
        }

        if (SaleOrder::count() > 0) {
            return;
        }

        Sequence::firstOrCreate(
            ['code' => 'sale.order'],
            ['prefix' => 'SO', 'padding' => 5, 'number_next' => 1, 'number_increment' => 1]
        );

        $partnersData = [
            ['name' => 'Elena Vance', 'email' => 'elena@atelier.us', 'country_code' => 'US', 'city' => 'New York', 'segment' => 'women'],
            ['name' => 'Kenji Sato', 'email' => 'kenji@tokyo-studio.jp', 'country_code' => 'JP', 'city' => 'Tokyo', 'segment' => 'men'],
            ['name' => 'Clara Sterling', 'email' => 'clara@mayfair.co.uk', 'country_code' => 'UK', 'city' => 'London', 'segment' => 'women'],
            ['name' => 'Min-ji Park', 'email' => 'minji@seoul-mode.kr', 'country_code' => 'KR', 'city' => 'Seoul', 'segment' => 'women'],
            ['name' => 'Mateo Ruiz', 'email' => 'mateo@madrid-wear.es', 'country_code' => 'ES', 'city' => 'Madrid', 'segment' => 'men'],
            ['name' => 'Aria Montgomery', 'email' => 'aria@soho.us', 'country_code' => 'US', 'city' => 'Los Angeles', 'segment' => 'women'],
            ['name' => 'Haruki Tanaka', 'email' => 'haruki@osaka-select.jp', 'country_code' => 'JP', 'city' => 'Osaka', 'segment' => 'women'],
            ['name' => 'Oliver Reed', 'email' => 'oliver@shoreditch.uk', 'country_code' => 'UK', 'city' => 'London', 'segment' => 'men'],
        ];

        $partners = [];
        foreach ($partnersData as $p) {
            $partners[] = Partner::create($p);
        }

        User::firstOrCreate(
            ['email' => 'admin@stockly.io'],
            [
                'name' => 'Stockly Admin',
                'password' => 'stockly-admin-2026',
                'role' => UserRole::Admin,
                'partner_id' => $partners[0]->id,
            ]
        );

        User::firstOrCreate(
            ['email' => 'elena@atelier.us'],
            [
                'name' => 'Elena Vance',
                'password' => 'stockly-customer-2026',
                'role' => UserRole::Customer,
                'partner_id' => $partners[0]->id,
            ]
        );

        $catalog = [
            ['sku' => 'SKU-1', 'name' => 'Jacquemus Largo', 'cat' => 'T-shirts', 'price' => 108.30, 'old' => 114.00, 'disc' => 5],
            ['sku' => 'SKU-2', 'name' => 'Aries x Umbro Centenary', 'cat' => 'T-shirts', 'price' => 129.60, 'old' => 140.90, 'disc' => 8],
            ['sku' => 'SKU-3', 'name' => 'There Was One', 'cat' => 'Jeans', 'price' => 264.35, 'old' => 311.00, 'disc' => 15],
            ['sku' => 'SKU-4', 'name' => 'Sleeved Cardigan', 'cat' => 'Hoodies', 'price' => 52.25, 'old' => 55.00, 'disc' => 5],
            ['sku' => 'SKU-5', 'name' => 'Nothing Tech Shell', 'cat' => 'Jackets', 'price' => 210.00, 'old' => 240.00, 'disc' => 12],
            ['sku' => 'SKU-6', 'name' => 'Monolith Heavy Hoodie', 'cat' => 'Hoodies', 'price' => 145.00, 'old' => 160.00, 'disc' => 9],
            ['sku' => 'SKU-7', 'name' => 'Studio Cargo Denim', 'cat' => 'Jeans', 'price' => 198.00, 'old' => 220.00, 'disc' => 10],
            ['sku' => 'SKU-8', 'name' => 'Atelier Puffer Vest', 'cat' => 'Jackets', 'price' => 175.00, 'old' => 195.00, 'disc' => 10],
        ];

        $now = Carbon::now();
        $seqNum = 1;
        // Generate 36 realistic orders across the past 6 months + last 7 days
        for ($i = 0; $i < 36; $i++) {
            $partner = $partners[$i % count($partners)];
            $itemA = $catalog[$i % count($catalog)];
            $itemB = $catalog[($i + 3) % count($catalog)];
            $qtyA = ($i % 4) + 1;
            $qtyB = ($i % 3) + 1;

            $daysAgo = match (true) {
                $i < 10 => $i % 7,         // recent 7 days for dot-matrix heatmap
                $i < 20 => 10 + ($i % 20), // this month
                default => 32 + (($i - 20) * 10),
            };
            $orderDate = $now->copy()->subDays($daysAgo)->subHours($i % 12);
            $isCancelled = ($i % 9 === 8);
            $state = $isCancelled ? OrderStatus::Cancel : OrderStatus::Sale;

            $subA = round($itemA['price'] * $qtyA, 2);
            $subB = round($itemB['price'] * $qtyB, 2);
            $total = round($subA + $subB, 2);

            $orderName = 'SO' . str_pad((string) $seqNum, 5, '0', STR_PAD_LEFT);
            $seqNum++;

            $order = SaleOrder::create([
                'name' => $orderName,
                'partner_id' => $partner->id,
                'state' => $state,
                'locked' => false,
                'delivery_status' => $isCancelled ? DeliveryStatus::Pending : DeliveryStatus::Full,
                'pricelist_id' => 1,
                'currency' => 'USD',
                'amount_untaxed' => $total,
                'amount_tax' => 0,
                'amount_total' => $total,
                'picking_ref' => "WH/OUT/" . str_pad((string) ($seqNum - 1), 5, '0', STR_PAD_LEFT),
                'source' => $i % 4 === 0 ? 'telegram' : 'web',
                'date_order' => $orderDate,
                'created_at' => $orderDate,
                'updated_at' => $orderDate,
            ]);

            $order->lines()->createMany([
                [
                    'sku' => $itemA['sku'],
                    'product_name' => $itemA['name'],
                    'category_name' => $itemA['cat'],
                    'product_uom_qty' => $qtyA,
                    'qty_delivered' => $isCancelled ? 0 : $qtyA,
                    'price_unit' => $itemA['price'],
                    'old_price' => $itemA['old'],
                    'discount' => $itemA['disc'],
                    'tax_rate' => 0,
                    'price_subtotal' => $subA,
                    'price_tax' => 0,
                    'price_total' => $subA,
                    'created_at' => $orderDate,
                    'updated_at' => $orderDate,
                ],
                [
                    'sku' => $itemB['sku'],
                    'product_name' => $itemB['name'],
                    'category_name' => $itemB['cat'],
                    'product_uom_qty' => $qtyB,
                    'qty_delivered' => $isCancelled ? 0 : $qtyB,
                    'price_unit' => $itemB['price'],
                    'old_price' => $itemB['old'],
                    'discount' => $itemB['disc'],
                    'tax_rate' => 0,
                    'price_subtotal' => $subB,
                    'price_tax' => 0,
                    'price_total' => $subB,
                    'created_at' => $orderDate,
                    'updated_at' => $orderDate,
                ],
            ]);

            MailMessage::create([
                'model' => 'sale.order',
                'res_id' => $order->id,
                'channel' => $i % 4 === 0 ? 'telegram' : 'email',
                'recipient' => $partner->email,
                'subject' => $isCancelled ? "Order {$orderName} cancelled" : "Order Confirmation: {$orderName}",
                'body' => $isCancelled
                    ? "Order {$orderName} cancelled and stock released."
                    : "Order {$orderName} confirmed for \${$total} USD.",
                'status' => 'sent',
                'created_at' => $orderDate,
                'updated_at' => $orderDate,
            ]);
        }

        Sequence::where('code', 'sale.order')->update(['number_next' => $seqNum]);
    }
}
