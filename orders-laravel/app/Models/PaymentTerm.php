<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PaymentTerm extends Model
{
    protected $fillable = ['name', 'days', 'note', 'active'];
    protected $casts = ['days' => 'integer', 'active' => 'boolean'];
}
