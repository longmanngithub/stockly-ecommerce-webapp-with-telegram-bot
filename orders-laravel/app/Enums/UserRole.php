<?php

namespace App\Enums;

enum UserRole: string
{
    case Customer = 'customer';
    case Viewer = 'viewer';
    case Salesman = 'salesman';
    case SalesManager = 'sales_manager';
    case InventoryUser = 'inventory_user';
    case InventoryManager = 'inventory_manager';
    case PurchasingManager = 'purchasing_manager';
    case Admin = 'admin';
    case SuperAdmin = 'super_admin';

    public function isStaff(): bool
    {
        return $this !== self::Customer;
    }

    public function isAdmin(): bool
    {
        return $this === self::Admin || $this === self::SuperAdmin;
    }
}
