<?php

namespace App\Services;

final class RbacCatalog
{
    public const PERMISSIONS = [
        ['key' => 'catalog.read', 'group' => 'catalog', 'label' => 'View Catalog & Pricing'],
        ['key' => 'catalog.write', 'group' => 'catalog', 'label' => 'Create & Edit Products'],
        ['key' => 'inventory.read', 'group' => 'inventory', 'label' => 'Inspect Stock & Warehouses'],
        ['key' => 'inventory.write', 'group' => 'inventory', 'label' => 'Adjust Stock, Lots & Scrap'],
        ['key' => 'inventory.transfers', 'group' => 'inventory', 'label' => 'Validate & Return Transfers'],
        ['key' => 'inventory.orderpoints', 'group' => 'inventory', 'label' => 'Manage Reorder Rules'],
        ['key' => 'suppliers.read', 'group' => 'purchasing', 'label' => 'View Suppliers & Vendor Prices'],
        ['key' => 'suppliers.write', 'group' => 'purchasing', 'label' => 'Manage Suppliers & Pricelists'],
        ['key' => 'purchasing.read', 'group' => 'purchasing', 'label' => 'View Purchase Orders & RFQs'],
        ['key' => 'purchasing.write', 'group' => 'purchasing', 'label' => 'Create & Confirm Purchase Orders'],
        ['key' => 'purchasing.receive', 'group' => 'purchasing', 'label' => 'Receive POs & Run Replenishment'],
        ['key' => 'orders.read', 'group' => 'sales', 'label' => 'View All Sales Orders & Quotes'],
        ['key' => 'orders.write', 'group' => 'sales', 'label' => 'Create, Send & Confirm Quotations'],
        ['key' => 'orders.deliver', 'group' => 'sales', 'label' => 'Deliver Sales Orders'],
        ['key' => 'orders.cancel', 'group' => 'sales', 'label' => 'Cancel Sales Orders'],
        ['key' => 'orders.lock', 'group' => 'sales', 'label' => 'Lock & Unlock Orders'],
        ['key' => 'invoices.read', 'group' => 'sales', 'label' => 'View Customer Invoices'],
        ['key' => 'invoices.write', 'group' => 'sales', 'label' => 'Create, Post & Pay Invoices'],
        ['key' => 'accounting.read', 'group' => 'accounting', 'label' => 'View Bills, Payments & Journals'],
        ['key' => 'accounting.write', 'group' => 'accounting', 'label' => 'Create Bills, Refunds & Tax Config'],
        ['key' => 'contacts.read', 'group' => 'contacts', 'label' => 'View Customers & Vendors Directory'],
        ['key' => 'contacts.write', 'group' => 'contacts', 'label' => 'Create & Edit Contacts'],
        ['key' => 'reports.read', 'group' => 'reports', 'label' => 'View Analytics & Export CSV'],
        ['key' => 'reports.sync', 'group' => 'reports', 'label' => 'Trigger Analytics Sync'],
        ['key' => 'bot.manage', 'group' => 'system', 'label' => 'Run Bot Simulator & Alerts'],
        ['key' => 'users.read', 'group' => 'users', 'label' => 'View Users & Permissions'],
        ['key' => 'users.manage', 'group' => 'users', 'label' => 'Create, Edit & Override Users'],
        ['key' => 'roles.manage', 'group' => 'users', 'label' => 'Create & Modify RBAC Roles'],
        ['key' => 'audit.read', 'group' => 'system', 'label' => 'Inspect Immutable Audit Log'],
        ['key' => 'settings.manage', 'group' => 'system', 'label' => 'Manage Platform Settings & Jobs'],
        ['key' => 'onboarding.manage', 'group' => 'system', 'label' => 'Run Super Admin Platform Setup'],
    ];

    public static function roleDefaults(): array
    {
        $all = array_column(self::PERMISSIONS, 'key');
        return [
            'super_admin' => [
                'name' => 'Super Administrator',
                'description' => 'Full unrestricted platform access including onboarding, RBAC roles, and system settings.',
                'permissions' => $all,
            ],
            'admin' => [
                'name' => 'Operations Administrator',
                'description' => 'Full operational control across catalog, inventory, purchasing, sales, reports, and user management.',
                'permissions' => array_values(array_diff($all, ['onboarding.manage'])),
            ],
            'sales_manager' => [
                'name' => 'Sales Manager',
                'description' => 'Manage quotations, sales orders, locking, cancellations, invoicing, and revenue reports.',
                'permissions' => ['catalog.read', 'inventory.read', 'orders.read', 'orders.write', 'orders.deliver', 'orders.cancel', 'orders.lock', 'invoices.read', 'invoices.write', 'accounting.read', 'accounting.write', 'contacts.read', 'contacts.write', 'reports.read'],
            ],
            'salesman' => [
                'name' => 'Sales Representative',
                'description' => 'Create quotations, confirm customer orders, and manage invoices.',
                'permissions' => ['catalog.read', 'inventory.read', 'orders.read', 'orders.write', 'orders.deliver', 'invoices.read', 'contacts.read', 'contacts.write', 'reports.read'],
            ],
            'inventory_manager' => [
                'name' => 'Warehouse & Inventory Manager',
                'description' => 'Manage products, stock adjustments, transfers, returns, lots, scrap, and reorder rules.',
                'permissions' => ['catalog.read', 'catalog.write', 'inventory.read', 'inventory.write', 'inventory.transfers', 'inventory.orderpoints', 'suppliers.read', 'purchasing.read', 'purchasing.receive', 'contacts.read'],
            ],
            'inventory_user' => [
                'name' => 'Warehouse Clerk',
                'description' => 'View stock quants and execute cycle counts and transfers.',
                'permissions' => ['catalog.read', 'inventory.read', 'inventory.write', 'inventory.transfers'],
            ],
            'purchasing_manager' => [
                'name' => 'Procurement Manager',
                'description' => 'Manage suppliers, vendor pricelists, replenishment runs, and purchase orders.',
                'permissions' => ['catalog.read', 'inventory.read', 'inventory.orderpoints', 'suppliers.read', 'suppliers.write', 'purchasing.read', 'purchasing.write', 'purchasing.receive', 'invoices.read', 'accounting.read', 'accounting.write', 'contacts.read', 'contacts.write'],
            ],
            'viewer' => [
                'name' => 'Read-Only Auditor',
                'description' => 'Read-only visibility across catalog, inventory, sales, purchasing, reports, and audit logs.',
                'permissions' => ['catalog.read', 'inventory.read', 'suppliers.read', 'purchasing.read', 'orders.read', 'invoices.read', 'accounting.read', 'contacts.read', 'reports.read', 'audit.read'],
            ],
            'customer' => [
                'name' => 'Storefront Customer',
                'description' => 'Browse public catalog and manage own customer orders.',
                'permissions' => ['catalog.read'],
            ],
        ];
    }
}
