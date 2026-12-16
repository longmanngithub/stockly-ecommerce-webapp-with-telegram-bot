<?php

namespace Database\Seeders;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use App\Enums\UserRole;
use App\Models\Activity;
use App\Models\CrmActivityPlan;
use App\Models\CrmLead;
use App\Models\CrmLostReason;
use App\Models\CrmRecurringPlan;
use App\Models\CrmStage;
use App\Models\CrmTag;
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
use App\Models\SalesTeamMember;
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
            $role->permissions()->sync(array_values(array_intersect_key($permMap, array_flip($cfg['permissions']))));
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
            ['code' => 'crm_recompute_scoring', 'name' => 'Recompute CRM Predictive Lead Scores', 'interval_minutes' => 1440],
            ['code' => 'crm_auto_assign', 'name' => 'Auto-Assign Unassigned CRM Leads to Teams', 'interval_minutes' => 60],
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
        MailTemplate::firstOrCreate(['name' => 'CRM Follow-up Proposal'], ['model' => 'crm.lead', 'subject' => 'Following up on {{object.name}}', 'body' => 'Hello {{object.contact_name}}, we prepared pricing options for your team.', 'active' => true]);
        MailTemplate::firstOrCreate(['name' => 'CRM Welcome Lead'], ['model' => 'crm.lead', 'subject' => 'Thanks for contacting Stockly ({{object.reference}})', 'body' => 'Hello {{object.contact_name}}, our sales team received your inquiry and will follow up shortly.', 'active' => true]);

        Sequence::firstOrCreate(
            ['code' => 'crm.lead'],
            ['prefix' => 'CRM', 'padding' => 5, 'number_next' => 1, 'number_increment' => 1]
        );

        $stageNew = CrmStage::firstOrCreate(['name' => 'New'], ['sequence' => 1, 'is_won' => false, 'fold' => false, 'rotting_threshold_days' => 7, 'default_probability' => 15, 'requirements' => 'Initial lead or inquiry captured. Verify contact email and needs.']);
        $stageQualified = CrmStage::firstOrCreate(['name' => 'Qualified'], ['sequence' => 2, 'is_won' => false, 'fold' => false, 'rotting_threshold_days' => 10, 'default_probability' => 40, 'requirements' => 'Budget, authority, and hardware timeline confirmed.']);
        $stageProp = CrmStage::firstOrCreate(['name' => 'Proposition'], ['sequence' => 3, 'is_won' => false, 'fold' => false, 'rotting_threshold_days' => 14, 'default_probability' => 70, 'requirements' => 'Formal quotation sent and under commercial review.']);
        $stageWon = CrmStage::firstOrCreate(['name' => 'Won'], ['sequence' => 70, 'is_won' => true, 'fold' => false, 'rotting_threshold_days' => 0, 'default_probability' => 100, 'requirements' => 'Order confirmed or contract signed.']);

        $reasonPrice = CrmLostReason::firstOrCreate(['name' => 'Too expensive'], ['active' => true]);
        CrmLostReason::firstOrCreate(['name' => "We don't have people/skills"], ['active' => true]);
        CrmLostReason::firstOrCreate(['name' => 'Not enough stock'], ['active' => true]);
        CrmLostReason::firstOrCreate(['name' => 'Chose competitor'], ['active' => true]);
        CrmLostReason::firstOrCreate(['name' => 'No response'], ['active' => true]);

        $planMonthly = CrmRecurringPlan::firstOrCreate(['name' => 'Monthly'], ['number_of_months' => 1, 'sequence' => 1, 'active' => true]);
        $planYearly = CrmRecurringPlan::firstOrCreate(['name' => 'Yearly'], ['number_of_months' => 12, 'sequence' => 2, 'active' => true]);
        CrmRecurringPlan::firstOrCreate(['name' => 'Over 3 years'], ['number_of_months' => 36, 'sequence' => 3, 'active' => true]);
        CrmRecurringPlan::firstOrCreate(['name' => 'Over 5 years'], ['number_of_months' => 60, 'sequence' => 4, 'active' => true]);

        $tagEnt = CrmTag::firstOrCreate(['name' => 'Enterprise'], ['color' => '#C8161E']);
        $tagAudio = CrmTag::firstOrCreate(['name' => 'Audio'], ['color' => '#1A1A1A']);
        $tagMobile = CrmTag::firstOrCreate(['name' => 'Mobile'], ['color' => '#246B34']);
        $tagLaunch = CrmTag::firstOrCreate(['name' => 'Retail Launch'], ['color' => '#8F5F00']);
        $tagVip = CrmTag::firstOrCreate(['name' => 'VIP'], ['color' => '#005FCC']);
        CrmTag::firstOrCreate(['name' => 'Product'], ['color' => '#595959']);

        CrmActivityPlan::firstOrCreate(
            ['name' => 'B2B Qualification Plan'],
            [
                'active' => true,
                'steps' => [
                    ['activity_type' => 'email', 'summary' => 'Send hardware catalog and pricing tier', 'delay_days' => 1],
                    ['activity_type' => 'call', 'summary' => 'Discovery call on deployment timeline', 'delay_days' => 3],
                    ['activity_type' => 'meeting', 'summary' => 'Review draft quotation with buyer', 'delay_days' => 7],
                ],
            ]
        );
        CrmActivityPlan::firstOrCreate(
            ['name' => 'Enterprise Deal Follow-up'],
            [
                'active' => true,
                'steps' => [
                    ['activity_type' => 'todo', 'summary' => 'Verify warehouse stock allocation', 'delay_days' => 1],
                    ['activity_type' => 'email', 'summary' => 'Deliver final commercial proposal', 'delay_days' => 4],
                ],
            ]
        );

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

        $elenaPartner = $partners[0] ?? Partner::where('email', 'elena@atelier.us')->first();
        $kenjiPartner = $partners[1] ?? Partner::where('email', 'kenji@tokyo-studio.jp')->first();

        $demoUsers = [
            [
                'email' => 'superadmin@stockly.io',
                'name' => 'Platform Super Admin',
                'password' => 'stockly-superadmin-2026',
                'role' => UserRole::SuperAdmin,
                'partner_id' => null,
            ],
            [
                'email' => 'admin@stockly.io',
                'name' => 'Operations Admin',
                'password' => 'stockly-admin-2026',
                'role' => UserRole::Admin,
                'partner_id' => null,
            ],
            [
                'email' => 'sales.manager@stockly.io',
                'name' => 'Marcus Chen',
                'password' => 'stockly-salesmgr-2026',
                'role' => UserRole::SalesManager,
                'partner_id' => null,
            ],
            [
                'email' => 'sales.rep@stockly.io',
                'name' => 'Sophia Laurent',
                'password' => 'stockly-salesrep-2026',
                'role' => UserRole::Salesman,
                'partner_id' => null,
            ],
            [
                'email' => 'warehouse.manager@stockly.io',
                'name' => 'David Kim',
                'password' => 'stockly-whmgr-2026',
                'role' => UserRole::InventoryManager,
                'partner_id' => null,
            ],
            [
                'email' => 'warehouse.clerk@stockly.io',
                'name' => 'Liam O\'Connor',
                'password' => 'stockly-whclerk-2026',
                'role' => UserRole::InventoryUser,
                'partner_id' => null,
            ],
            [
                'email' => 'procurement@stockly.io',
                'name' => 'Priya Nair',
                'password' => 'stockly-procure-2026',
                'role' => UserRole::PurchasingManager,
                'partner_id' => null,
            ],
            [
                'email' => 'auditor@stockly.io',
                'name' => 'Hannah Berg',
                'password' => 'stockly-auditor-2026',
                'role' => UserRole::Viewer,
                'partner_id' => null,
            ],
            [
                'email' => 'elena@atelier.us',
                'name' => 'Elena Vance',
                'password' => 'stockly-customer-2026',
                'role' => UserRole::Customer,
                'partner_id' => $elenaPartner?->id,
            ],
            [
                'email' => 'kenji@tokyo-studio.jp',
                'name' => 'Kenji Sato',
                'password' => 'stockly-customer-2026',
                'role' => UserRole::Customer,
                'partner_id' => $kenjiPartner?->id,
            ],
        ];

        foreach ($demoUsers as $cfg) {
            User::firstOrCreate(
                ['email' => $cfg['email']],
                [
                    'name' => $cfg['name'],
                    'password' => $cfg['password'],
                    'role' => $cfg['role'],
                    'partner_id' => $cfg['partner_id'],
                    'is_active' => true,
                ]
            );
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

        if (SaleOrder::count() === 0) {
        Sequence::firstOrCreate(
            ['code' => 'sale.order'],
            ['prefix' => 'SO', 'padding' => 5, 'number_next' => 1, 'number_increment' => 1]
        );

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

        // Seed realistic CRM pipeline & leads if empty (runs on fresh and existing DBs alike)
        if (CrmLead::count() === 0) {
            $crmPartners = Partner::where('partner_type', '!=', 'vendor')->orderBy('id')->take(4)->get();
            $directTeam = SalesTeam::where('name', 'Direct Retail Sales')->first();
            $b2bTeam = SalesTeam::where('name', 'Enterprise B2B Accounts')->first();
            $owner = User::where('email', 'sales.manager@stockly.io')->first()
                ?? User::where('email', 'admin@stockly.io')->first()
                ?? User::first();
            $salesRep = User::where('email', 'sales.rep@stockly.io')->first();
            if ($owner && $b2bTeam) {
                SalesTeamMember::firstOrCreate(
                    ['sales_team_id' => $b2bTeam->id, 'user_id' => $owner->id],
                    ['assignment_max' => 40, 'assignment_optout' => false, 'active' => true]
                );
            }
            if ($owner && $directTeam) {
                SalesTeamMember::firstOrCreate(
                    ['sales_team_id' => $directTeam->id, 'user_id' => $owner->id],
                    ['assignment_max' => 50, 'assignment_optout' => false, 'active' => true]
                );
            }
            if ($salesRep && $directTeam) {
                SalesTeamMember::firstOrCreate(
                    ['sales_team_id' => $directTeam->id, 'user_id' => $salesRep->id],
                    ['assignment_max' => 50, 'assignment_optout' => false, 'active' => true]
                );
            }

            $now = Carbon::now();
            $samples = [
                [
                    'reference' => 'CRM00001', 'name' => 'Tokyo Studio Flagship Audio Refresh', 'type' => 'opportunity',
                    'stage_id' => $stageProp->id, 'team_id' => $b2bTeam?->id, 'user_id' => $owner?->id,
                    'partner_id' => $crmPartners[1]->id ?? null, 'contact_name' => 'Kenji Sato', 'partner_name' => 'Tokyo Studio',
                    'email_from' => 'kenji@tokyo-studio.jp', 'phone' => '+81-3-5550-0142', 'country_code' => 'JP',
                    'expected_revenue' => 18500, 'recurring_revenue' => 1200, 'recurring_plan_id' => $planYearly->id,
                    'probability' => 75, 'priority' => 3, 'won_status' => 'pending', 'source' => 'manual',
                    'date_deadline' => $now->copy()->addDays(10)->toDateString(),
                    'date_open' => $now->copy()->subDays(6), 'date_last_stage_update' => $now->copy()->subDays(3),
                    'tags' => [$tagEnt->id, $tagAudio->id],
                ],
                [
                    'reference' => 'CRM00002', 'name' => 'Mayfair Retail Phone (4a) Pro Launch', 'type' => 'opportunity',
                    'stage_id' => $stageQualified->id, 'team_id' => $directTeam?->id, 'user_id' => $owner?->id,
                    'partner_id' => $crmPartners[2]->id ?? null, 'contact_name' => 'Clara Sterling', 'partner_name' => 'Mayfair Concept Store',
                    'email_from' => 'clara@mayfair.co.uk', 'phone' => '+44-20-7946-0921', 'country_code' => 'UK',
                    'expected_revenue' => 24000, 'recurring_revenue' => 0, 'recurring_plan_id' => null,
                    'probability' => 45, 'priority' => 2, 'won_status' => 'pending', 'source' => 'web',
                    'utm_source' => 'storefront', 'utm_medium' => 'modal',
                    'date_deadline' => $now->copy()->addDays(22)->toDateString(),
                    'date_open' => $now->copy()->subDays(4), 'date_last_stage_update' => $now->copy()->subDays(2),
                    'tags' => [$tagMobile->id, $tagLaunch->id],
                ],
                [
                    'reference' => 'CRM00003', 'name' => 'Seoul Mode Accessories Bundle (Stale)', 'type' => 'opportunity',
                    'stage_id' => $stageNew->id, 'team_id' => $directTeam?->id, 'user_id' => $owner?->id,
                    'partner_id' => $crmPartners[3]->id ?? null, 'contact_name' => 'Min-ji Park', 'partner_name' => 'Seoul Mode',
                    'email_from' => 'minji@seoul-mode.kr', 'phone' => '+82-2-555-0193', 'country_code' => 'KR',
                    'expected_revenue' => 9200, 'recurring_revenue' => 0, 'recurring_plan_id' => null,
                    'probability' => 15, 'priority' => 1, 'won_status' => 'pending', 'source' => 'telegram',
                    'date_deadline' => $now->copy()->subDays(2)->toDateString(),
                    'date_open' => $now->copy()->subDays(12), 'date_last_stage_update' => $now->copy()->subDays(12),
                    'tags' => [$tagAudio->id],
                ],
                [
                    'reference' => 'CRM00004', 'name' => 'Atelier US Annual Device Support & Fleet', 'type' => 'opportunity',
                    'stage_id' => $stageWon->id, 'team_id' => $b2bTeam?->id, 'user_id' => $owner?->id,
                    'partner_id' => $crmPartners[0]->id ?? null, 'contact_name' => 'Elena Vance', 'partner_name' => 'Atelier US',
                    'email_from' => 'elena@atelier.us', 'phone' => '+1-212-555-0188', 'country_code' => 'US',
                    'expected_revenue' => 32000, 'recurring_revenue' => 2400, 'recurring_plan_id' => $planYearly->id,
                    'probability' => 100, 'priority' => 3, 'won_status' => 'won', 'source' => 'referral',
                    'date_deadline' => $now->copy()->subDays(5)->toDateString(),
                    'date_open' => $now->copy()->subDays(20), 'date_closed' => $now->copy()->subDays(5),
                    'day_open' => 1.5, 'day_close' => 15.0,
                    'date_last_stage_update' => $now->copy()->subDays(5),
                    'tags' => [$tagVip->id, $tagEnt->id],
                ],
                [
                    'reference' => 'CRM00005', 'name' => 'Nordic Co. CMF Watch Bulk Order', 'type' => 'opportunity',
                    'stage_id' => $stageProp->id, 'team_id' => $b2bTeam?->id, 'user_id' => $owner?->id,
                    'contact_name' => 'Soren Lindqvist', 'partner_name' => 'Nordic Tech Group',
                    'email_from' => 'soren@nordictech.se', 'phone' => '+46-8-501-2400', 'country_code' => 'SE',
                    'expected_revenue' => 14500, 'recurring_revenue' => 300, 'recurring_plan_id' => $planMonthly->id,
                    'probability' => 0, 'priority' => 1, 'won_status' => 'lost', 'active' => false,
                    'lost_reason_id' => $reasonPrice->id, 'lost_feedback' => 'Requested 28% volume discount beyond margin floor.',
                    'source' => 'manual', 'date_closed' => $now->copy()->subDays(8), 'day_close' => 11.0,
                    'date_last_stage_update' => $now->copy()->subDays(8),
                    'tags' => [$tagEnt->id],
                ],
                [
                    'reference' => 'CRM00006', 'name' => 'Storefront Inquiry: 40x Phone (4a) for Team', 'type' => 'lead',
                    'stage_id' => $stageNew->id, 'team_id' => null, 'user_id' => null,
                    'contact_name' => 'Lucas Meyer', 'partner_name' => 'Berlin Mobility GmbH',
                    'email_from' => 'lucas@berlin-mobility.de', 'phone' => '+49-30-5550-820', 'country_code' => 'DE',
                    'expected_revenue' => 17960, 'probability' => 25, 'priority' => 2, 'won_status' => 'pending',
                    'source' => 'web', 'utm_source' => 'storefront', 'utm_medium' => 'quote_modal',
                    'description' => 'Looking for 40 unlocked Phone (4a) devices with EU VAT invoice.',
                    'date_last_stage_update' => $now->copy()->subDay(),
                    'tags' => [$tagMobile->id],
                ],
                [
                    'reference' => 'CRM00007', 'name' => 'Telegram Request: Headphone (1) Pro Wholesale', 'type' => 'lead',
                    'stage_id' => $stageNew->id, 'team_id' => null, 'user_id' => null,
                    'contact_name' => 'Nadia Chen', 'partner_name' => 'Soundbar SG',
                    'email_from' => 'nadia@soundbar.sg', 'phone' => '+65-6789-4120', 'country_code' => 'SG',
                    'telegram_username' => 'nadiachen_sg',
                    'expected_revenue' => 10470, 'probability' => 20, 'priority' => 1, 'won_status' => 'pending',
                    'source' => 'telegram', 'description' => 'Need pricing for 30 units of Headphone (1) Pro.',
                    'date_last_stage_update' => $now,
                    'tags' => [$tagAudio->id],
                ],
            ];

            $crmSeq = 1;
            foreach ($samples as $row) {
                $tagIds = $row['tags'] ?? [];
                unset($row['tags']);
                $prob = (float) $row['probability'];
                $months = ($row['recurring_plan_id'] ?? null) === $planYearly->id ? 12 : 1;
                $rec = (float) ($row['recurring_revenue'] ?? 0);
                $mrr = $months > 0 ? round($rec / $months, 2) : 0;
                $lead = CrmLead::create($row + [
                    'automated_probability' => $prob,
                    'is_automated_probability' => true,
                    'prorated_revenue' => round(((float) $row['expected_revenue']) * $prob / 100, 2),
                    'recurring_revenue_monthly' => $mrr,
                    'recurring_revenue_monthly_prorated' => round($mrr * $prob / 100, 2),
                ]);
                if (!empty($tagIds)) {
                    $lead->tags()->sync($tagIds);
                }
                if ($lead->won_status === 'pending' && $lead->type === 'opportunity') {
                    Activity::create([
                        'res_model' => 'crm.lead',
                        'res_id' => (string) $lead->id,
                        'activity_type' => 'call',
                        'summary' => 'Follow up on commercial terms',
                        'due_date' => $now->copy()->addDays(2)->toDateString(),
                        'assigned_to_id' => $owner?->id,
                        'state' => 'open',
                    ]);
                }
                $crmSeq++;
            }
            Sequence::where('code', 'crm.lead')->update(['number_next' => $crmSeq]);
        }
    }
}
