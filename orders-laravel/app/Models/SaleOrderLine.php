<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaleOrderLine extends Model
{
    protected $fillable = [
        'order_id',
        'sku',
        'product_name',
        'category_name',
        'product_uom_qty',
        'uom_name',
        'qty_delivered',
        'qty_invoiced',
        'price_unit',
        'purchase_cost',
        'margin',
        'old_price',
        'discount',
        'tax_rate',
        'tax_id',
        'display_type',
        'price_subtotal',
        'price_tax',
        'price_total',
    ];

    protected $casts = [
        'product_uom_qty' => 'float',
        'qty_delivered' => 'float',
        'qty_invoiced' => 'float',
        'price_unit' => 'float',
        'purchase_cost' => 'float',
        'margin' => 'float',
        'old_price' => 'float',
        'discount' => 'float',
        'tax_rate' => 'float',
        'price_subtotal' => 'float',
        'price_tax' => 'float',
        'price_total' => 'float',
    ];

    public function order(): BelongsTo
    {
        return $this->belongsTo(SaleOrder::class, 'order_id');
    }
}
