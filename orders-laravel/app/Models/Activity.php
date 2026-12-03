<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Activity extends Model
{
    protected $fillable = [
        'res_model', 'res_id', 'activity_type', 'summary', 'note', 'due_date',
        'assigned_to_id', 'state', 'completed_at',
    ];

    protected $casts = ['due_date' => 'date', 'completed_at' => 'datetime'];

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to_id');
    }
}
