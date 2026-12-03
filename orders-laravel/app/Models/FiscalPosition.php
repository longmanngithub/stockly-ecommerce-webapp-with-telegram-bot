<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FiscalPosition extends Model
{
    protected $fillable = ['name', 'country_code', 'tax_rate_override', 'auto_apply', 'active'];
    protected $casts = ['tax_rate_override' => 'float', 'auto_apply' => 'boolean', 'active' => 'boolean'];
}
