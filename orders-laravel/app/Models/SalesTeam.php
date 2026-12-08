<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SalesTeam extends Model
{
    protected $fillable = [
        'name',
        'leader_id',
        'invoiced_target',
        'active',
        'use_leads',
        'use_opportunities',
        'assignment_optout',
        'alias_email',
        'assignment_rules',
    ];

    protected $casts = [
        'invoiced_target' => 'float',
        'active' => 'boolean',
        'use_leads' => 'boolean',
        'use_opportunities' => 'boolean',
        'assignment_optout' => 'boolean',
        'assignment_rules' => 'array',
    ];

    public function leader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'leader_id');
    }

    public function members(): HasMany
    {
        return $this->hasMany(SalesTeamMember::class, 'sales_team_id');
    }

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'team_id');
    }
}
