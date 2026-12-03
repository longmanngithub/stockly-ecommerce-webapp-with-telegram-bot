<?php

namespace App\Models;

use App\Enums\DeliveryStatus;
use App\Enums\OrderStatus;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SaleOrder extends Model
{
    protected $fillable = [
        'name',
        'partner_id',
        'state',
        'locked',
        'delivery_status',
        'pricelist_id',
        'currency',
        'amount_untaxed',
        'amount_tax',
        'amount_total',
        'picking_ref',
        'picking_id',
        'source',
        'idempotency_key',
        'note',
        'date_order',
        'validity_date',
        'payment_terms',
        'client_order_ref',
        'salesperson_id',
    ];

    protected $casts = [
        'state' => OrderStatus::class,
        'delivery_status' => DeliveryStatus::class,
        'locked' => 'boolean',
        'amount_untaxed' => 'float',
        'amount_tax' => 'float',
        'amount_total' => 'float',
        'date_order' => 'datetime',
        'validity_date' => 'date',
    ];

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class, 'sale_order_id');
    }

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(SaleOrderLine::class, 'order_id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(MailMessage::class, 'res_id')
            ->where('model', 'sale.order')
            ->latest('id');
    }
}
