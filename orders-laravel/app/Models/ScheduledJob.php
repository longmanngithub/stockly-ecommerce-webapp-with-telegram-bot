<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ScheduledJob extends Model
{
    protected $fillable = ['code', 'name', 'interval_minutes', 'active', 'last_run_at', 'last_status', 'last_output'];

    protected $casts = ['active' => 'boolean', 'interval_minutes' => 'integer', 'last_run_at' => 'datetime'];
}
