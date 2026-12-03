<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Tax extends Model
{
    protected $fillable = ['name', 'type_tax_use', 'amount_type', 'amount', 'active'];
    protected $casts = ['amount' => 'float', 'active' => 'boolean'];
}
