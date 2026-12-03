<?php

namespace App\Exceptions;

use RuntimeException;

class OutOfStockException extends RuntimeException
{
    public function __construct(public readonly string $sku)
    {
        parent::__construct("Insufficient available stock for SKU {$sku}");
    }
}
