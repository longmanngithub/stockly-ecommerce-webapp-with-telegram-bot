<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Partner extends Model
{
    protected $fillable = [
        'name',
        'email',
        'phone',
        'country_code',
        'city',
        'street',
        'zip',
        'segment',
        'partner_type',
        'vat',
        'payment_term_id',
        'pricelist_id',
        'credit_limit',
        'tags',
        'notes',
        'avatar_url',
        'is_company',
        'telegram_chat_id',
        'telegram_username',
        'active',
    ];

    protected $casts = [
        'is_company' => 'boolean',
        'active' => 'boolean',
        'credit_limit' => 'float',
        'tags' => 'array',
    ];

    public function orders(): HasMany
    {
        return $this->hasMany(SaleOrder::class);
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'partner_id');
    }
}
