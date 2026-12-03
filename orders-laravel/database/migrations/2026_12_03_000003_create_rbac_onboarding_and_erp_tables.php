<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('roles', function (Blueprint $table): void {
            $table->id();
            $table->string('slug', 64)->unique();
            $table->string('name', 100);
            $table->string('description')->nullable();
            $table->boolean('is_system')->default(false);
            $table->timestamps();
        });

        Schema::create('permissions', function (Blueprint $table): void {
            $table->id();
            $table->string('key', 64)->unique();
            $table->string('group', 40);
            $table->string('label', 120);
            $table->string('description')->nullable();
            $table->timestamps();
        });

        Schema::create('role_permissions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('role_id')->constrained('roles')->cascadeOnDelete();
            $table->foreignId('permission_id')->constrained('permissions')->cascadeOnDelete();
            $table->unique(['role_id', 'permission_id']);
        });

        Schema::create('user_permission_overrides', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('permission_id')->constrained('permissions')->cascadeOnDelete();
            $table->string('effect', 16)->default('grant'); // grant | revoke
            $table->timestamps();
            $table->unique(['user_id', 'permission_id']);
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->foreignId('custom_role_id')->nullable()->after('role')->constrained('roles')->nullOnDelete();
            $table->text('avatar_url')->nullable()->after('partner_id');
            $table->boolean('is_active')->default(true)->after('avatar_url');
            $table->timestamp('last_login_at')->nullable()->after('is_active');
        });

        Schema::create('platform_settings', function (Blueprint $table): void {
            $table->id();
            $table->string('company_name', 120)->default('Stockly Enterprise');
            $table->text('company_logo_url')->nullable();
            $table->string('currency', 8)->default('USD');
            $table->decimal('default_tax_rate', 6, 3)->default(0);
            $table->string('country_code', 8)->default('US');
            $table->string('timezone', 64)->default('UTC');
            $table->string('default_warehouse_code', 16)->default('WH');
            $table->boolean('auto_replenish_enabled')->default(true);
            $table->boolean('s3_enabled')->default(true);
            $table->string('telegram_bot_username', 80)->nullable();
            $table->timestamp('onboarding_completed_at')->nullable();
            $table->foreignId('onboarding_completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->date('validity_date')->nullable()->after('date_order');
            $table->string('payment_terms', 64)->default('immediate')->after('validity_date');
            $table->string('client_order_ref', 80)->nullable()->after('payment_terms');
            $table->foreignId('salesperson_id')->nullable()->after('partner_id')->constrained('users')->nullOnDelete();
        });

        Schema::create('quotation_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->text('note')->nullable();
            $table->integer('validity_days')->default(14);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('quotation_template_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('template_id')->constrained('quotation_templates')->cascadeOnDelete();
            $table->string('sku', 40);
            $table->string('product_name', 160);
            $table->decimal('quantity', 12, 2)->default(1);
            $table->decimal('price_unit', 12, 2)->default(0);
        });

        Schema::create('invoices', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 48)->unique();
            $table->foreignId('sale_order_id')->constrained('sale_orders')->cascadeOnDelete();
            $table->foreignId('partner_id')->constrained('partners')->cascadeOnDelete();
            $table->string('state', 24)->default('draft'); // draft | posted | paid | cancel
            $table->decimal('amount_untaxed', 14, 2)->default(0);
            $table->decimal('amount_tax', 14, 2)->default(0);
            $table->decimal('amount_total', 14, 2)->default(0);
            $table->decimal('amount_paid', 14, 2)->default(0);
            $table->string('payment_method', 40)->nullable();
            $table->date('due_date')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
        });

        Schema::create('activities', function (Blueprint $table): void {
            $table->id();
            $table->string('res_model', 48); // sale.order | purchase.order
            $table->string('res_id', 64);
            $table->string('activity_type', 24)->default('todo'); // call | email | meeting | todo
            $table->string('summary', 160);
            $table->text('note')->nullable();
            $table->date('due_date')->nullable();
            $table->foreignId('assigned_to_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('state', 16)->default('open'); // open | done
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['res_model', 'res_id']);
        });

        Schema::create('scheduled_jobs', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 64)->unique();
            $table->string('name', 120);
            $table->integer('interval_minutes')->default(60);
            $table->boolean('active')->default(true);
            $table->timestamp('last_run_at')->nullable();
            $table->string('last_status', 24)->default('idle');
            $table->text('last_output')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scheduled_jobs');
        Schema::dropIfExists('activities');
        Schema::dropIfExists('invoices');
        Schema::dropIfExists('quotation_template_lines');
        Schema::dropIfExists('quotation_templates');
        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('salesperson_id');
            $table->dropColumn(['validity_date', 'payment_terms', 'client_order_ref']);
        });
        Schema::dropIfExists('platform_settings');
        Schema::table('users', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('custom_role_id');
            $table->dropColumn(['avatar_url', 'is_active', 'last_login_at']);
        });
        Schema::dropIfExists('user_permission_overrides');
        Schema::dropIfExists('role_permissions');
        Schema::dropIfExists('permissions');
        Schema::dropIfExists('roles');
    }
};
