<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmStage extends Model
{
    protected $fillable = [
        'name',
        'sequence',
        'is_won',
        'fold',
        'rotting_threshold_days',
        'default_probability',
        'requirements',
        'team_id',
    ];

    protected $casts = [
        'sequence' => 'integer',
        'is_won' => 'boolean',
        'fold' => 'boolean',
        'rotting_threshold_days' => 'integer',
        'default_probability' => 'float',
    ];

    public function team(): BelongsTo
    {
        return $this->belongsTo(SalesTeam::class, 'team_id');
    }

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'stage_id');
    }
}
