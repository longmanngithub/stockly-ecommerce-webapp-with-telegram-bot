<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Journal extends Model
{
    protected $fillable = ['name', 'code', 'type', 'currency', 'active'];
    protected $casts = ['active' => 'boolean'];
}
