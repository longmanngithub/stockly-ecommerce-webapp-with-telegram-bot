<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SalesTeam extends Model
{
    protected $fillable = ['name', 'leader_id', 'invoiced_target', 'active'];
    protected $casts = ['invoiced_target' => 'float', 'active' => 'boolean'];
}
