<?php

namespace App\Enums;

enum DeliveryStatus: string
{
    case Pending = 'pending';
    case Started = 'started';
    case Partial = 'partial';
    case Full = 'full';
}
