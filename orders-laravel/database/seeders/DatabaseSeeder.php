<?php

namespace Database\Seeders;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\Currency;
use App\Models\FiscalPosition;
use App\Models\Journal;
use App\Models\MailMessage;
use App\Models\MailTemplate;
use App\Models\Partner;
use App\Models\PaymentTerm;
use App\Models\Permission;
use App\Models\PlatformSetting;
use App\Models\QuotationTemplate;
use App\Models\Role;
use App\Models\SaleOrder;
use App\Models\SalesTeam;
use App\Models\ScheduledJob;
use App\Models\Sequence;
use App\Models\Tax;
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
        foreach (RbacCatalog::dbRows() as $p) {
            $permModel = Permission::updateOrCreate(['key' => $p['key']], $p);
            $permMap[$p['key']] = $permModel->id;
        }
        foreach (RbacCatalog::roleDefaults() as $slug => $cfg) {
            $role = Role::firstOrCreate(
                ['slug' => $slug],
                [
                    'name' => $cfg['name'],
                    'description' => $cfg['description'],
                    'color' => $cfg['color'] ?? '#2563EB',
                    'is_system' => true,
                ]
            );
            $role->permissions()->syncWithoutDetaching(array_values(array_intersect_key($permMap, array_flip($cfg['permissions']))));
        }

        // Default Platform Settings & Scheduled Jobs
        $settings = PlatformSetting::current();
        if (!$settings->onboarding_completed_at) {
            $settings->onboarding_completed_at = now();
            $settings->save();
        }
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
                'name' => 'Nothing Flagship Retail Launch Kit',
                'note' => 'Net 14 days flagship phone and audio bundle',
                'validity_days' => 14,
                'active' => true,
            ]);
            $tpl->lines()->create(['sku' => 'SKU-1', 'product_name' => 'Phone (4a) Pro', 'quantity' => 5, 'price_unit' => 579.00]);
            $tpl->lines()->create(['sku' => 'SKU-5', 'product_name' => 'Headphone (1) Pro', 'quantity' => 3, 'price_unit' => 349.00]);
        }

        // Default Sales Teams, Taxes, Payment Terms, Journals, Currencies, Fiscal Positions & Mail Templates
        SalesTeam::firstOrCreate(['name' => 'Direct Retail Sales'], ['invoiced_target' => 75000, 'active' => true]);
        SalesTeam::firstOrCreate(['name' => 'Enterprise B2B Accounts'], ['invoiced_target' => 250000, 'active' => true]);

        Tax::firstOrCreate(['name' => 'Tax Exempt (0%)'], ['type_tax_use' => 'sale', 'amount_type' => 'percent', 'amount' => 0, 'active' => true]);
        Tax::firstOrCreate(['name' => 'Standard Sales VAT (8.5%)'], ['type_tax_use' => 'sale', 'amount_type' => 'percent', 'amount' => 8.5, 'active' => true]);
        Tax::firstOrCreate(['name' => 'Purchase Import VAT (10%)'], ['type_tax_use' => 'purchase', 'amount_type' => 'percent', 'amount' => 10.0, 'active' => true]);

        PaymentTerm::firstOrCreate(['name' => 'Immediate Payment'], ['days' => 0, 'note' => 'Due upon order confirmation', 'active' => true]);
        PaymentTerm::firstOrCreate(['name' => 'Net 15 Days'], ['days' => 15, 'note' => 'Due within 15 calendar days', 'active' => true]);
        PaymentTerm::firstOrCreate(['name' => 'Net 30 Days'], ['days' => 30, 'note' => 'Due within 30 calendar days', 'active' => true]);

        Journal::firstOrCreate(['code' => 'INV'], ['name' => 'Customer Invoices', 'type' => 'sale', 'currency' => 'USD', 'active' => true]);
        Journal::firstOrCreate(['code' => 'BILL'], ['name' => 'Vendor Bills', 'type' => 'purchase', 'currency' => 'USD', 'active' => true]);
        Journal::firstOrCreate(['code' => 'BNK1'], ['name' => 'Main Bank Account', 'type' => 'bank', 'currency' => 'USD', 'active' => true]);
        Journal::firstOrCreate(['code' => 'CSH1'], ['name' => 'Petty Cash', 'type' => 'cash', 'currency' => 'USD', 'active' => true]);

        Currency::firstOrCreate(['code' => 'USD'], ['name' => 'US Dollar', 'symbol' => '$', 'rate' => 1.0, 'active' => true]);
        Currency::firstOrCreate(['code' => 'EUR'], ['name' => 'Euro', 'symbol' => '€', 'rate' => 0.92, 'active' => true]);
        Currency::firstOrCreate(['code' => 'GBP'], ['name' => 'British Pound', 'symbol' => '£', 'rate' => 0.79, 'active' => true]);
        Currency::firstOrCreate(['code' => 'JPY'], ['name' => 'Japanese Yen', 'symbol' => '¥', 'rate' => 149.50, 'active' => true]);

        FiscalPosition::firstOrCreate(['name' => 'Domestic Standard'], ['country_code' => 'US', 'tax_rate_override' => null, 'auto_apply' => true, 'active' => true]);
        FiscalPosition::firstOrCreate(['name' => 'EU Reverse Charge'], ['country_code' => 'FR', 'tax_rate_override' => 0, 'auto_apply' => false, 'active' => true]);

        MailTemplate::firstOrCreate(['name' => 'Sales Quotation Email'], ['model' => 'sale.order', 'subject' => 'Quotation {{object.name}} Ready', 'body' => 'Please review your quotation details and accept online.', 'active' => true]);
        MailTemplate::firstOrCreate(['name' => 'Customer Invoice Notice'], ['model' => 'account.move', 'subject' => 'Invoice {{object.name}} Posted', 'body' => 'Your invoice is posted and ready for payment.', 'active' => true]);

        Partner::firstOrCreate(['email' => 'supply@precision-acoustics.cn'], [
            'name' => 'Shenzhen Precision Acoustics', 'country_code' => 'CN', 'city' => 'Shenzhen',
            'segment' => 'vip', 'partner_type' => 'vendor', 'is_company' => true, 'vat' => 'CN914403007788',
        ]);
        Partner::firstOrCreate(['email' => 'ops@london-assembly.co.uk'], [
            'name' => 'London Industrial Assembly', 'country_code' => 'UK', 'city' => 'London',
            'segment' => 'vip', 'partner_type' => 'vendor', 'is_company' => true, 'vat' => 'GB392817465',
        ]);
        Partner::firstOrCreate(['email' => 'orders@taipei-semi.tw'], [
            'name' => 'Taipei Semiconductor & Power', 'country_code' => 'TW', 'city' => 'Taipei',
            'segment' => 'vip', 'partner_type' => 'vendor', 'is_company' => true, 'vat' => 'TW28491032',
        ]);

        $elenaPartner = Partner::where('email', 'elena@atelier.us')->first();
        $superAdmin = User::firstOrCreate(
            ['email' => 'superadmin@stockly.io'],
            [
                'name' => 'Platform Super Admin',
                'password' => 'stockly-superadmin-2026',
                'role' => UserRole::SuperAdmin,
                'is_active' => true,
            ]
        );
        $adminUser = User::firstOrCreate(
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
            $elenaUser = User::firstOrCreate(
                ['email' => 'elena@atelier.us'],
                [
                    'name' => 'Elena Vance',
                    'password' => 'stockly-customer-2026',
                    'role' => UserRole::Customer,
                    'partner_id' => $elenaPartner->id,
                    'is_active' => true,
                ]
            );
            $elenaUser->invalidateRbacCache();
        }

        // Backfill user_roles pivot for every seeded or pre-existing user missing their primary role
        $roleIdBySlug = Role::pluck('id', 'slug');
        foreach (User::with('roles')->get() as $u) {
            $slug = $u->role?->value;
            if ($slug && isset($roleIdBySlug[$slug]) && !$u->roles->contains('id', $roleIdBySlug[$slug])) {
                $u->roles()->syncWithoutDetaching([$roleIdBySlug[$slug]]);
            }
            $u->invalidateRbacCache();
        }
        unset($superAdmin, $adminUser);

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
            $partners[] = Partner::firstOrCreate(['email' => $p['email']], $p);
        }

        $seededAdmin = User::firstOrCreate(
            ['email' => 'admin@stockly.io'],
            [
                'name' => 'Stockly Admin',
                'password' => 'stockly-admin-2026',
                'role' => UserRole::Admin,
                'partner_id' => $partners[0]->id,
            ]
        );
        if ($adminRoleId = Role::where('slug', 'admin')->value('id')) {
            $seededAdmin->roles()->syncWithoutDetaching([$adminRoleId]);
        }

        $seededElena = User::firstOrCreate(
            ['email' => 'elena@atelier.us'],
            [
                'name' => 'Elena Vance',
                'password' => 'stockly-customer-2026',
                'role' => UserRole::Customer,
                'partner_id' => $partners[0]->id,
            ]
        );
        if ($custRoleId = Role::where('slug', 'customer')->value('id')) {
            $seededElena->roles()->syncWithoutDetaching([$custRoleId]);
        }

        $catalog = [
            ['sku' => 'SKU-1', 'name' => 'Phone (4a) Pro', 'cat' => 'Phones', 'price' => 579.00, 'old' => 629.00, 'disc' => 8],
            ['sku' => 'SKU-2', 'name' => 'Phone (4a)', 'cat' => 'Phones', 'price' => 449.00, 'old' => 479.00, 'disc' => 6],
            ['sku' => 'SKU-3', 'name' => 'Phone (4b)', 'cat' => 'Phones', 'price' => 299.00, 'old' => 329.00, 'disc' => 9],
            ['sku' => 'SKU-4', 'name' => 'Ear (a)', 'cat' => 'Audio', 'price' => 49.00, 'old' => 59.00, 'disc' => 17],
            ['sku' => 'SKU-5', 'name' => 'Headphone (1) Pro', 'cat' => 'Audio', 'price' => 349.00, 'old' => 379.00, 'disc' => 8],
            ['sku' => 'SKU-6', 'name' => 'Ear (3a)', 'cat' => 'Audio', 'price' => 99.00, 'old' => 109.00, 'disc' => 9],
            ['sku' => 'SKU-7', 'name' => 'CMF Watch 3 Pro', 'cat' => 'Watches', 'price' => 99.00, 'old' => 119.00, 'disc' => 17],
            ['sku' => 'SKU-8', 'name' => 'Phone (3)', 'cat' => 'Phones', 'price' => 699.00, 'old' => 749.00, 'disc' => 7],
            ['sku' => 'SKU-9', 'name' => 'CMF Speaker M', 'cat' => 'CMF', 'price' => 99.00, 'old' => 119.00, 'disc' => 17],
            ['sku' => 'SKU-10', 'name' => 'CMF Buds Pro 2', 'cat' => 'CMF', 'price' => 59.00, 'old' => 69.00, 'disc' => 14],
            ['sku' => 'SKU-11', 'name' => 'CMF Speaker S', 'cat' => 'CMF', 'price' => 49.00, 'old' => 59.00, 'disc' => 17],
            ['sku' => 'SKU-12', 'name' => 'Headphone (1)', 'cat' => 'Audio', 'price' => 249.00, 'old' => 279.00, 'disc' => 11],
            ['sku' => 'SKU-13', 'name' => 'Headphone (a)', 'cat' => 'Audio', 'price' => 149.00, 'old' => 169.00, 'disc' => 12],
            ['sku' => 'SKU-14', 'name' => 'Ear (open)', 'cat' => 'Audio', 'price' => 89.00, 'old' => 99.00, 'disc' => 10],
            ['sku' => 'SKU-15', 'name' => 'CMF Power 140W GaN', 'cat' => 'Accessories', 'price' => 65.00, 'old' => 75.00, 'disc' => 13],
            ['sku' => 'SKU-16', 'name' => 'CMF Power 100W GaN', 'cat' => 'Accessories', 'price' => 49.00, 'old' => 55.00, 'disc' => 11],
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
