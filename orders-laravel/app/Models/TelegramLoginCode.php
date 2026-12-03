<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TelegramLoginCode extends Model
{
    protected $fillable = [
        'code_hash',
        'telegram_chat_id',
        'telegram_username',
        'telegram_name',
        'expires_at',
        'used_at',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
        'used_at' => 'datetime',
    ];

    public function isValid(): bool
    {
        return $this->used_at === null && $this->expires_at->isFuture();
    }
}
