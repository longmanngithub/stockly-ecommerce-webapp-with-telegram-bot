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
        'segment',
        'is_company',
        'telegram_chat_id',
        'telegram_username',
        'active',
    ];

    protected $casts = [
        'is_company' => 'boolean',
        'active' => 'boolean',
    ];

    public function orders(): HasMany
    {
        return $this->hasMany(SaleOrder::class);
    }
}
