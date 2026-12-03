<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Invoice extends Model
{
    protected $fillable = [
        'name', 'sale_order_id', 'partner_id', 'state', 'amount_untaxed',
        'amount_tax', 'amount_total', 'amount_paid', 'payment_method', 'due_date', 'paid_at',
    ];

    protected $casts = [
        'amount_untaxed' => 'float',
        'amount_tax' => 'float',
        'amount_total' => 'float',
        'amount_paid' => 'float',
        'due_date' => 'date',
        'paid_at' => 'datetime',
    ];

    public function saleOrder(): BelongsTo
    {
        return $this->belongsTo(SaleOrder::class);
    }

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }
}
