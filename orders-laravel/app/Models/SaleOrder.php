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
        'sales_team_id',
        'opportunity_id',
        'payment_term_id',
        'fiscal_position_id',
        'invoicing_policy',
        'invoice_status',
        'payment_state',
        'utm_campaign',
        'utm_medium',
        'utm_source',
        'signed_by',
        'signed_at',
        'optional_lines',
        'template_id',
        'margin_total',
    ];

    protected $casts = [
        'state' => OrderStatus::class,
        'delivery_status' => DeliveryStatus::class,
        'locked' => 'boolean',
        'amount_untaxed' => 'float',
        'amount_tax' => 'float',
        'amount_total' => 'float',
        'margin_total' => 'float',
        'date_order' => 'datetime',
        'validity_date' => 'date',
        'signed_at' => 'datetime',
        'optional_lines' => 'array',
    ];

    public function salesTeam(): BelongsTo
    {
        return $this->belongsTo(SalesTeam::class);
    }

    public function opportunity(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'opportunity_id');
    }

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
