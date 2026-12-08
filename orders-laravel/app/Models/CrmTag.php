<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class CrmTag extends Model
{
    protected $fillable = ['name', 'color'];

    public function leads(): BelongsToMany
    {
        return $this->belongsToMany(CrmLead::class, 'crm_lead_tag', 'tag_id', 'lead_id');
    }
}
