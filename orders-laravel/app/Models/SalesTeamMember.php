<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesTeamMember extends Model
{
    protected $fillable = [
        'sales_team_id',
        'user_id',
        'assignment_max',
        'assignment_optout',
        'active',
    ];

    protected $casts = [
        'assignment_max' => 'integer',
        'assignment_optout' => 'boolean',
        'active' => 'boolean',
    ];

    public function team(): BelongsTo
    {
        return $this->belongsTo(SalesTeam::class, 'sales_team_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
