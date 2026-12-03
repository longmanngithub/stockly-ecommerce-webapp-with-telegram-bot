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
        'qty_delivered',
        'price_unit',
        'old_price',
        'discount',
        'tax_rate',
        'price_subtotal',
        'price_tax',
        'price_total',
    ];

    protected $casts = [
        'product_uom_qty' => 'float',
        'qty_delivered' => 'float',
        'price_unit' => 'float',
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
