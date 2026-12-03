<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Invoice extends Model
{
    protected $fillable = [
        'name', 'move_type', 'sale_order_id', 'purchase_order_id', 'purchase_order_ref',
        'partner_id', 'journal_id', 'payment_term_id', 'state', 'payment_state', 'currency',
        'amount_untaxed', 'amount_tax', 'amount_total', 'amount_paid', 'payment_method',
        'three_way_match', 'reversed_entry_id', 'lines', 'notes', 'due_date', 'paid_at',
    ];

    protected $casts = [
        'amount_untaxed' => 'float',
        'amount_tax' => 'float',
        'amount_total' => 'float',
        'amount_paid' => 'float',
        'lines' => 'array',
        'due_date' => 'date',
        'paid_at' => 'datetime',
    ];

    public function payments(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function journal(): BelongsTo
    {
        return $this->belongsTo(Journal::class);
    }

    public function saleOrder(): BelongsTo
    {
        return $this->belongsTo(SaleOrder::class);
    }

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }
}
