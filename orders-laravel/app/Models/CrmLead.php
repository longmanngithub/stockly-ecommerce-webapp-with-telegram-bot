<?php

namespace App\Models;

use App\Models\Relations\StringForeignKeyHasMany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmLead extends Model
{
    protected $fillable = [
        'reference',
        'name',
        'type',
        'active',
        'priority',
        'won_status',
        'stage_id',
        'user_id',
        'team_id',
        'partner_id',
        'lost_reason_id',
        'recurring_plan_id',
        'expected_revenue',
        'prorated_revenue',
        'recurring_revenue',
        'recurring_revenue_monthly',
        'recurring_revenue_monthly_prorated',
        'probability',
        'automated_probability',
        'is_automated_probability',
        'contact_name',
        'partner_name',
        'job_position',
        'email_from',
        'phone',
        'website',
        'street',
        'city',
        'zip',
        'country_code',
        'referred',
        'telegram_chat_id',
        'telegram_username',
        'description',
        'lost_feedback',
        'source',
        'utm_campaign',
        'utm_medium',
        'utm_source',
        'date_deadline',
        'date_open',
        'date_closed',
        'date_conversion',
        'date_last_stage_update',
        'day_open',
        'day_close',
    ];

    protected $casts = [
        'active' => 'boolean',
        'priority' => 'integer',
        'expected_revenue' => 'float',
        'prorated_revenue' => 'float',
        'recurring_revenue' => 'float',
        'recurring_revenue_monthly' => 'float',
        'recurring_revenue_monthly_prorated' => 'float',
        'probability' => 'float',
        'automated_probability' => 'float',
        'is_automated_probability' => 'boolean',
        'date_deadline' => 'date',
        'date_open' => 'datetime',
        'date_closed' => 'datetime',
        'date_conversion' => 'datetime',
        'date_last_stage_update' => 'datetime',
        'day_open' => 'float',
        'day_close' => 'float',
    ];

    public function stage(): BelongsTo
    {
        return $this->belongsTo(CrmStage::class, 'stage_id');
    }

    public function salesperson(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function team(): BelongsTo
    {
        return $this->belongsTo(SalesTeam::class, 'team_id');
    }

    public function partner(): BelongsTo
    {
        return $this->belongsTo(Partner::class, 'partner_id');
    }

    public function lostReason(): BelongsTo
    {
        return $this->belongsTo(CrmLostReason::class, 'lost_reason_id');
    }

    public function recurringPlan(): BelongsTo
    {
        return $this->belongsTo(CrmRecurringPlan::class, 'recurring_plan_id');
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(CrmTag::class, 'crm_lead_tag', 'lead_id', 'tag_id');
    }

    public function orders(): HasMany
    {
        return $this->hasMany(SaleOrder::class, 'opportunity_id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(MailMessage::class, 'res_id')
            ->where('model', 'crm.lead')
            ->latest('id');
    }

    public function activities(): StringForeignKeyHasMany
    {
        $instance = $this->newRelatedInstance(Activity::class);

        return (new StringForeignKeyHasMany(
            $instance->newQuery(),
            $this,
            $instance->qualifyColumn('res_id'),
            $this->getKeyName()
        ))
            ->where('res_model', 'crm.lead')
            ->latest('id');
    }

    public function daysInStage(): int
    {
        $ref = $this->date_last_stage_update ?? $this->created_at;
        if (!$ref) {
            return 0;
        }
        return max(0, (int) $ref->diffInDays(now()));
    }

    public function isRotting(): bool
    {
        if (!$this->active || $this->won_status !== 'pending') {
            return false;
        }
        $threshold = (int) ($this->stage?->rotting_threshold_days ?? 0);
        if ($threshold <= 0) {
            return false;
        }
        return $this->daysInStage() >= $threshold;
    }

    public function emailState(): string
    {
        if (!$this->email_from) {
            return 'missing';
        }
        return filter_var($this->email_from, FILTER_VALIDATE_EMAIL) !== false ? 'correct' : 'incorrect';
    }

    public function phoneState(): string
    {
        if (!$this->phone) {
            return 'missing';
        }
        $digits = preg_replace('/\D+/', '', $this->phone) ?? '';
        return strlen($digits) >= 7 && strlen($digits) <= 15 ? 'correct' : 'incorrect';
    }
}
