<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class QuotationTemplateLine extends Model
{
    public $timestamps = false;

    protected $fillable = ['template_id', 'sku', 'product_name', 'quantity', 'price_unit'];

    protected $casts = ['quantity' => 'float', 'price_unit' => 'float'];
}
