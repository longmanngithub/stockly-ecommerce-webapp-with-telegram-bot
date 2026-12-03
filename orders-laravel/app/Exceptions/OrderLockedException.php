<?php

namespace App\Exceptions;

use RuntimeException;

class OrderLockedException extends RuntimeException
{
    public function __construct(string $orderRef)
    {
        parent::__construct("Sales order {$orderRef} is locked and cannot be cancelled.");
    }
}
