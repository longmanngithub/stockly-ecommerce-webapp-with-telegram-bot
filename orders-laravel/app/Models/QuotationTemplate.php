<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class QuotationTemplate extends Model
{
    protected $fillable = ['name', 'note', 'validity_days', 'active'];

    protected $casts = ['active' => 'boolean', 'validity_days' => 'integer'];

    public function lines(): HasMany
    {
        return $this->hasMany(QuotationTemplateLine::class, 'template_id');
    }
}
