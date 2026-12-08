<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('crm_stages', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->integer('sequence')->default(1)->index();
            $table->boolean('is_won')->default(false);
            $table->boolean('fold')->default(false);
            $table->integer('rotting_threshold_days')->default(0);
            $table->decimal('default_probability', 5, 2)->nullable();
            $table->text('requirements')->nullable();
            $table->foreignId('team_id')->nullable()->constrained('sales_teams')->nullOnDelete();
            $table->timestamps();

            $table->index('team_id');
        });

        Schema::create('crm_lost_reasons', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 160);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('crm_recurring_plans', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->unsignedInteger('number_of_months')->default(1);
            $table->integer('sequence')->default(10);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('crm_tags', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80)->unique();
            $table->string('color', 24)->default('#595959');
            $table->timestamps();
        });

        Schema::create('crm_activity_plans', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->boolean('active')->default(true);
            $table->json('steps');
            $table->timestamps();
        });

        Schema::create('crm_leads', function (Blueprint $table): void {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->string('name', 200);
            $table->string('type', 16)->default('opportunity'); // lead | opportunity
            $table->boolean('active')->default(true);
            $table->unsignedTinyInteger('priority')->default(0); // 0..3
            $table->string('won_status', 16)->default('pending'); // pending | won | lost

            $table->foreignId('stage_id')->constrained('crm_stages');
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('team_id')->nullable()->constrained('sales_teams')->nullOnDelete();
            $table->foreignId('partner_id')->nullable()->constrained('partners')->nullOnDelete();
            $table->foreignId('lost_reason_id')->nullable()->constrained('crm_lost_reasons')->nullOnDelete();
            $table->foreignId('recurring_plan_id')->nullable()->constrained('crm_recurring_plans')->nullOnDelete();

            $table->decimal('expected_revenue', 14, 2)->default(0);
            $table->decimal('prorated_revenue', 14, 2)->default(0);
            $table->decimal('recurring_revenue', 14, 2)->default(0);
            $table->decimal('recurring_revenue_monthly', 14, 2)->default(0);
            $table->decimal('recurring_revenue_monthly_prorated', 14, 2)->default(0);
            $table->decimal('probability', 5, 2)->default(10);
            $table->decimal('automated_probability', 5, 2)->default(10);
            $table->boolean('is_automated_probability')->default(true);

            $table->string('contact_name', 120)->nullable();
            $table->string('partner_name', 160)->nullable();
            $table->string('job_position', 120)->nullable();
            $table->string('email_from', 160)->nullable()->index();
            $table->string('phone', 40)->nullable();
            $table->string('website', 255)->nullable();
            $table->string('street', 160)->nullable();
            $table->string('city', 80)->nullable();
            $table->string('zip', 24)->nullable();
            $table->string('country_code', 8)->nullable();
            $table->string('referred', 120)->nullable();
            $table->string('telegram_chat_id', 64)->nullable();
            $table->string('telegram_username', 64)->nullable();
            $table->text('description')->nullable();
            $table->text('lost_feedback')->nullable();

            $table->string('source', 32)->default('manual'); // manual | web | telegram | email | referral
            $table->string('utm_campaign', 80)->nullable();
            $table->string('utm_medium', 80)->nullable();
            $table->string('utm_source', 80)->nullable();

            $table->date('date_deadline')->nullable()->index();
            $table->timestamp('date_open')->nullable();
            $table->timestamp('date_closed')->nullable();
            $table->timestamp('date_conversion')->nullable();
            $table->timestamp('date_last_stage_update')->nullable();
            $table->decimal('day_open', 10, 2)->default(0);
            $table->decimal('day_close', 10, 2)->default(0);
            $table->timestamps();

            $table->index('stage_id');
            $table->index('user_id');
            $table->index('team_id');
            $table->index('partner_id');
            $table->index('lost_reason_id');
            $table->index('recurring_plan_id');
            $table->index(['type', 'active', 'stage_id']);
            $table->index(['won_status', 'date_deadline']);
            $table->index(['team_id', 'user_id', 'active']);
        });

        Schema::create('crm_lead_tag', function (Blueprint $table): void {
            $table->foreignId('lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('tag_id')->constrained('crm_tags')->cascadeOnDelete();
            $table->primary(['lead_id', 'tag_id']);
            $table->index('tag_id');
        });

        Schema::create('sales_team_members', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('sales_team_id')->constrained('sales_teams')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->integer('assignment_max')->default(30);
            $table->boolean('assignment_optout')->default(false);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->unique(['sales_team_id', 'user_id']);
            $table->index('sales_team_id');
            $table->index('user_id');
        });

        Schema::table('sales_teams', function (Blueprint $table): void {
            $table->boolean('use_leads')->default(true)->after('active');
            $table->boolean('use_opportunities')->default(true)->after('use_leads');
            $table->boolean('assignment_optout')->default(false)->after('use_opportunities');
            $table->string('alias_email', 160)->nullable()->after('assignment_optout');
            $table->json('assignment_rules')->nullable()->after('alias_email');
        });

        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->foreignId('opportunity_id')->nullable()->after('sales_team_id')->constrained('crm_leads')->nullOnDelete();
            $table->index('opportunity_id');
        });

        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->boolean('crm_use_leads')->default(true)->after('telegram_bot_username');
            $table->boolean('crm_use_recurring_revenues')->default(true)->after('crm_use_leads');
            $table->boolean('crm_predictive_scoring')->default(true)->after('crm_use_recurring_revenues');
            $table->boolean('crm_auto_assign')->default(false)->after('crm_predictive_scoring');
        });
    }

    public function down(): void
    {
        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->dropColumn([
                'crm_use_leads',
                'crm_use_recurring_revenues',
                'crm_predictive_scoring',
                'crm_auto_assign',
            ]);
        });

        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('opportunity_id');
        });

        Schema::table('sales_teams', function (Blueprint $table): void {
            $table->dropColumn([
                'use_leads',
                'use_opportunities',
                'assignment_optout',
                'alias_email',
                'assignment_rules',
            ]);
        });

        Schema::dropIfExists('sales_team_members');
        Schema::dropIfExists('crm_lead_tag');
        Schema::dropIfExists('crm_leads');
        Schema::dropIfExists('crm_activity_plans');
        Schema::dropIfExists('crm_tags');
        Schema::dropIfExists('crm_recurring_plans');
        Schema::dropIfExists('crm_lost_reasons');
        Schema::dropIfExists('crm_stages');
    }
};
