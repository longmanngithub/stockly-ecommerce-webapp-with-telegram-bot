<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CrmActivityPlan extends Model
{
    protected $fillable = ['name', 'active', 'steps'];

    protected $casts = [
        'active' => 'boolean',
        'steps' => 'array',
    ];
}
