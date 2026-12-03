<?php

namespace App\Enums;

enum UserRole: string
{
    case Customer = 'customer';
    case Salesman = 'salesman';
    case InventoryUser = 'inventory_user';
    case Admin = 'admin';
}
