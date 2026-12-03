<?php

namespace App\Enums;

enum OrderStatus: string
{
    case Draft = 'draft';
    case Sent = 'sent';
    case Confirmed = 'confirmed';
    case Sale = 'sale';
    case Cancel = 'cancel';

    public function isConfirmed(): bool
    {
        return $this === self::Sale || $this === self::Confirmed;
    }
}
