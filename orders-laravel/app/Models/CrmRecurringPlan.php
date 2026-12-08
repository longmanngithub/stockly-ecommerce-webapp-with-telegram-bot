<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmRecurringPlan extends Model
{
    protected $fillable = ['name', 'number_of_months', 'sequence', 'active'];

    protected $casts = [
        'number_of_months' => 'integer',
        'sequence' => 'integer',
        'active' => 'boolean',
    ];

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'recurring_plan_id');
    }
}
