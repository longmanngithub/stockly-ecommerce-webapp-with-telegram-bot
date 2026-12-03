<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PlatformSetting extends Model
{
    protected $fillable = [
        'company_name',
        'company_logo_url',
        'currency',
        'default_tax_rate',
        'country_code',
        'timezone',
        'default_warehouse_code',
        'auto_replenish_enabled',
        's3_enabled',
        'telegram_bot_username',
        'onboarding_completed_at',
        'onboarding_completed_by',
    ];

    protected $casts = [
        'default_tax_rate' => 'float',
        'auto_replenish_enabled' => 'boolean',
        's3_enabled' => 'boolean',
        'onboarding_completed_at' => 'datetime',
    ];

    public static function current(): self
    {
        return self::first() ?? self::create([
            'company_name' => 'Stockly Enterprise',
            'currency' => 'USD',
            'country_code' => 'US',
            'timezone' => 'UTC',
            'default_warehouse_code' => 'WH',
            'auto_replenish_enabled' => true,
            's3_enabled' => true,
        ]);
    }
}
