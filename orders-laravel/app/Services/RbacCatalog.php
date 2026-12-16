<?php

namespace App\Services;

final class RbacCatalog
{
    public const SYSTEM_ONLY_PERMISSIONS = [
        'audit.read',
        'bot.manage',
        'settings.manage',
        'integrations.manage',
        'onboarding.manage',
        'roles.manage',
    ];

    public const PERMISSIONS = [
        ['key' => 'catalog.read', 'group' => 'catalog', 'parent' => null, 'label' => 'View Catalog & Pricing', 'description' => 'Browse products, hardware variants, and public pricelists.'],
        ['key' => 'catalog.write', 'group' => 'catalog', 'parent' => 'catalog.read', 'label' => 'Create & Edit Products', 'description' => 'Create, edit, or archive SKUs, categories, and variant media.'],
        ['key' => 'inventory.read', 'group' => 'inventory', 'parent' => null, 'label' => 'Inspect Stock & Warehouses', 'description' => 'View live warehouse quants, locations, and stock movements.'],
        ['key' => 'inventory.write', 'group' => 'inventory', 'parent' => 'inventory.read', 'label' => 'Adjust Stock, Lots & Scrap', 'description' => 'Record cycle counts, scrap orders, and lot serial numbers.'],
        ['key' => 'inventory.transfers', 'group' => 'inventory', 'parent' => 'inventory.read', 'label' => 'Validate & Return Transfers', 'description' => 'Execute internal warehouse moves, receipts, and returns.'],
        ['key' => 'inventory.orderpoints', 'group' => 'inventory', 'parent' => 'inventory.read', 'label' => 'Manage Reorder Rules', 'description' => 'Configure minimum stock thresholds and replenishment rules.'],
        ['key' => 'suppliers.read', 'group' => 'purchasing', 'parent' => null, 'label' => 'View Suppliers & Vendor Prices', 'description' => 'Inspect vendor directory, lead times, and vendor pricelists.'],
        ['key' => 'suppliers.write', 'group' => 'purchasing', 'parent' => 'suppliers.read', 'label' => 'Manage Suppliers & Pricelists', 'description' => 'Add suppliers and modify vendor pricing contracts.'],
        ['key' => 'purchasing.read', 'group' => 'purchasing', 'parent' => null, 'label' => 'View Purchase Orders & RFQs', 'description' => 'Review pending RFQs and confirmed purchase orders.'],
        ['key' => 'purchasing.write', 'group' => 'purchasing', 'parent' => 'purchasing.read', 'label' => 'Create & Confirm Purchase Orders', 'description' => 'Issue new RFQs and approve vendor purchase orders.'],
        ['key' => 'purchasing.receive', 'group' => 'purchasing', 'parent' => 'purchasing.read', 'label' => 'Receive POs & Run Replenishment', 'description' => 'Receive inbound shipments and trigger automated replenishment.'],
        ['key' => 'crm.read', 'group' => 'crm', 'parent' => null, 'label' => 'View CRM Leads & Pipeline', 'description' => 'Inspect leads, opportunities, forecast, activities, and CRM analytics.'],
        ['key' => 'crm.write', 'group' => 'crm', 'parent' => 'crm.read', 'label' => 'Manage CRM Deals & Quotes', 'description' => 'Create, edit, convert, merge, mark won/lost, and quote opportunities.'],
        ['key' => 'crm.manage', 'group' => 'crm', 'parent' => 'crm.write', 'label' => 'Configure CRM Pipeline & Rules', 'description' => 'Manage stages, lost reasons, recurring plans, tags, teams, and scoring.'],
        ['key' => 'orders.read', 'group' => 'sales', 'parent' => null, 'label' => 'View All Sales Orders & Quotes', 'description' => 'Access sales orders, quotes, and customer pipelines.'],
        ['key' => 'orders.write', 'group' => 'sales', 'parent' => 'orders.read', 'label' => 'Create, Send & Confirm Quotations', 'description' => 'Create quotations, send to buyers, and confirm orders.'],
        ['key' => 'orders.deliver', 'group' => 'sales', 'parent' => 'orders.read', 'label' => 'Deliver Sales Orders', 'description' => 'Validate outbound pickings and mark orders delivered.'],
        ['key' => 'orders.cancel', 'group' => 'sales', 'parent' => 'orders.read', 'label' => 'Cancel Sales Orders', 'description' => 'Cancel unlocked sales orders and release reserved stock.'],
        ['key' => 'orders.lock', 'group' => 'sales', 'parent' => 'orders.read', 'label' => 'Lock & Unlock Orders', 'description' => 'Prevent modifications on finalized sales orders.'],
        ['key' => 'invoices.read', 'group' => 'accounting', 'parent' => null, 'label' => 'View Customer Invoices', 'description' => 'Inspect posted invoices and payment status.'],
        ['key' => 'invoices.write', 'group' => 'accounting', 'parent' => 'invoices.read', 'label' => 'Create, Post & Pay Invoices', 'description' => 'Generate customer invoices, post entries, and register payments.'],
        ['key' => 'accounting.read', 'group' => 'accounting', 'parent' => null, 'label' => 'View Bills, Payments & Journals', 'description' => 'Access payment gateway usage, journals, and vendor bills.'],
        ['key' => 'accounting.write', 'group' => 'accounting', 'parent' => 'accounting.read', 'label' => 'Create Bills, Refunds & Tax Config', 'description' => 'Configure taxes, fiscal positions, journals, and issue refunds.'],
        ['key' => 'contacts.read', 'group' => 'contacts', 'parent' => null, 'label' => 'View Customers & Vendors Directory', 'description' => 'Browse partner records and linked Telegram profiles.'],
        ['key' => 'contacts.write', 'group' => 'contacts', 'parent' => 'contacts.read', 'label' => 'Create & Edit Contacts', 'description' => 'Create and update customer or vendor contact records.'],
        ['key' => 'reports.read', 'group' => 'reports', 'parent' => null, 'label' => 'View Analytics & Export CSV', 'description' => 'View revenue telemetry and download sales CSV exports.'],
        ['key' => 'reports.sync', 'group' => 'reports', 'parent' => 'reports.read', 'label' => 'Trigger Analytics Sync', 'description' => 'Synchronize transactional order data to the analytics warehouse.'],
        ['key' => 'users.read', 'group' => 'users', 'parent' => null, 'label' => 'View Users & Permissions', 'description' => 'Inspect staff directory, customer list, and RBAC assignments.'],
        ['key' => 'users.manage', 'group' => 'users', 'parent' => 'users.read', 'label' => 'Create, Edit & Override Users', 'description' => 'Invite staff, assign multiple roles, and grant/revoke overrides.'],
        ['key' => 'roles.manage', 'group' => 'users', 'parent' => 'users.read', 'label' => 'Create & Modify RBAC Roles', 'description' => 'Create custom roles, customize permissions, and manage role members.'],
        ['key' => 'audit.read', 'group' => 'system', 'parent' => null, 'label' => 'Inspect Immutable Audit Log', 'description' => 'Review security and operational events in the audit trail.'],
        ['key' => 'bot.manage', 'group' => 'system', 'parent' => null, 'label' => 'Run Bot Simulator & Alerts', 'description' => 'Test Telegram commands and view notification dispatch logs.'],
        ['key' => 'settings.manage', 'group' => 'system', 'parent' => null, 'label' => 'Manage Platform Settings & Jobs', 'description' => 'Configure SMTP, company branding, and run background jobs.'],
        ['key' => 'integrations.manage', 'group' => 'system', 'parent' => 'settings.manage', 'label' => 'Manage API Integrations & Vault', 'description' => 'Configure encrypted Stripe, CutLuy, Telegram, SMTP, and S3 credentials.'],
        ['key' => 'onboarding.manage', 'group' => 'system', 'parent' => 'settings.manage', 'label' => 'Run Super Admin Platform Setup', 'description' => 'Access initial platform bootstrap and configuration wizard.'],
    ];

    /**
     * @return array<string, ?string>
     */
    public static function parentMap(): array
    {
        $map = [];
        foreach (self::PERMISSIONS as $p) {
            $map[$p['key']] = $p['parent'] ?? null;
        }
        return $map;
    }

    /**
     * @return array<string, array{key: string, group: string, label: string, description: string}>
     */
    public static function dbRows(): array
    {
        return array_map(fn (array $p) => [
            'key' => $p['key'],
            'group' => $p['group'],
            'label' => $p['label'],
            'description' => $p['description'],
        ], self::PERMISSIONS);
    }

    public static function roleDefaults(): array
    {
        $all = array_column(self::PERMISSIONS, 'key');
        return [
            'super_admin' => [
                'name' => 'Super Administrator',
                'description' => 'Full unrestricted platform access including onboarding, RBAC roles, and system settings.',
                'color' => '#EA580C',
                'permissions' => $all,
            ],
            'admin' => [
                'name' => 'Operations Administrator',
                'description' => 'Operational management across catalog, inventory, purchasing, CRM, sales, invoicing, reports, and operational staff invitations (no system, vault, or RBAC role settings).',
                'color' => '#D71921',
                'permissions' => array_values(array_diff($all, self::SYSTEM_ONLY_PERMISSIONS)),
            ],
            'sales_manager' => [
                'name' => 'Sales Manager',
                'description' => 'Manage CRM pipelines, quotations, sales orders, locking, cancellations, invoicing, and revenue reports.',
                'color' => '#2563EB',
                'permissions' => ['catalog.read', 'inventory.read', 'crm.read', 'crm.write', 'crm.manage', 'orders.read', 'orders.write', 'orders.deliver', 'orders.cancel', 'orders.lock', 'invoices.read', 'invoices.write', 'accounting.read', 'accounting.write', 'contacts.read', 'contacts.write', 'reports.read'],
            ],
            'salesman' => [
                'name' => 'Sales Representative',
                'description' => 'Manage CRM pipeline deals, create quotations, confirm customer orders, and manage invoices.',
                'color' => '#0EA5E9',
                'permissions' => ['catalog.read', 'inventory.read', 'crm.read', 'crm.write', 'orders.read', 'orders.write', 'orders.deliver', 'invoices.read', 'contacts.read', 'contacts.write', 'reports.read'],
            ],
            'inventory_manager' => [
                'name' => 'Warehouse & Inventory Manager',
                'description' => 'Manage products, stock adjustments, transfers, returns, lots, scrap, and reorder rules.',
                'color' => '#10B981',
                'permissions' => ['catalog.read', 'catalog.write', 'inventory.read', 'inventory.write', 'inventory.transfers', 'inventory.orderpoints', 'suppliers.read', 'purchasing.read', 'purchasing.receive', 'contacts.read'],
            ],
            'inventory_user' => [
                'name' => 'Warehouse Clerk',
                'description' => 'View stock quants and execute cycle counts and transfers.',
                'color' => '#14B8A6',
                'permissions' => ['catalog.read', 'inventory.read', 'inventory.write', 'inventory.transfers'],
            ],
            'purchasing_manager' => [
                'name' => 'Procurement Manager',
                'description' => 'Manage suppliers, vendor pricelists, replenishment runs, and purchase orders.',
                'color' => '#8B5CF6',
                'permissions' => ['catalog.read', 'inventory.read', 'inventory.orderpoints', 'suppliers.read', 'suppliers.write', 'purchasing.read', 'purchasing.write', 'purchasing.receive', 'invoices.read', 'accounting.read', 'accounting.write', 'contacts.read', 'contacts.write'],
            ],
            'viewer' => [
                'name' => 'Read-Only Auditor',
                'description' => 'Read-only visibility across catalog, inventory, CRM, sales, purchasing, reports, and audit logs.',
                'color' => '#64748B',
                'permissions' => ['catalog.read', 'inventory.read', 'suppliers.read', 'purchasing.read', 'crm.read', 'orders.read', 'invoices.read', 'accounting.read', 'contacts.read', 'reports.read', 'audit.read'],
            ],
            'customer' => [
                'name' => 'Storefront Customer',
                'description' => 'Browse public catalog and manage own customer orders.',
                'color' => '#16A34A',
                'permissions' => ['catalog.read'],
            ],
        ];
    }
}
