<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Currency extends Model
{
    protected $fillable = ['code', 'name', 'symbol', 'rate', 'active'];
    protected $casts = ['rate' => 'float', 'active' => 'boolean'];
}
