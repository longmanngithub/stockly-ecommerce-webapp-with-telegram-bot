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
        'smtp_enabled',
        'smtp_host',
        'smtp_port',
        'smtp_encryption',
        'smtp_username',
        'smtp_password_enc',
        'smtp_from_address',
        'smtp_from_name',
    ];

    protected $hidden = [
        'smtp_password_enc',
    ];

    protected $appends = [
        'smtp_has_password',
    ];

    protected $casts = [
        'default_tax_rate' => 'float',
        'auto_replenish_enabled' => 'boolean',
        's3_enabled' => 'boolean',
        'smtp_enabled' => 'boolean',
        'smtp_port' => 'integer',
        'onboarding_completed_at' => 'datetime',
    ];

    public function getSmtpHasPasswordAttribute(): bool
    {
        return !empty($this->smtp_password_enc);
    }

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
            'smtp_enabled' => false,
            'smtp_host' => 'smtp.gmail.com',
            'smtp_port' => 587,
            'smtp_encryption' => 'tls',
            'smtp_from_name' => 'Stockly',
        ]);
    }
}
