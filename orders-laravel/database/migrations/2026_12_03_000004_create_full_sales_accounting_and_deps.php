<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('sales_teams', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->foreignId('leader_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('invoiced_target', 14, 2)->default(50000);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('taxes', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80);
            $table->string('type_tax_use', 16)->default('sale'); // sale | purchase | none
            $table->string('amount_type', 16)->default('percent'); // percent | fixed
            $table->decimal('amount', 8, 3)->default(0);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('payment_terms', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80);
            $table->integer('days')->default(0);
            $table->text('note')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('journals', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80);
            $table->string('code', 16)->unique();
            $table->string('type', 24)->default('sale'); // sale | purchase | bank | cash | general
            $table->string('currency', 8)->default('USD');
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('currencies', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 8)->unique();
            $table->string('name', 64);
            $table->string('symbol', 8)->default('$');
            $table->decimal('rate', 14, 6)->default(1);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('fiscal_positions', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->string('country_code', 8)->nullable();
            $table->decimal('tax_rate_override', 8, 3)->nullable();
            $table->boolean('auto_apply')->default(false);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('mail_templates', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 120);
            $table->string('model', 48)->default('sale.order');
            $table->string('subject', 200);
            $table->text('body');
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::table('partners', function (Blueprint $table): void {
            $table->string('partner_type', 16)->default('customer')->after('segment');
            $table->string('vat', 48)->nullable()->after('partner_type');
            $table->string('street', 160)->nullable()->after('city');
            $table->string('zip', 24)->nullable()->after('street');
            $table->foreignId('payment_term_id')->nullable()->after('zip')->constrained('payment_terms')->nullOnDelete();
            $table->integer('pricelist_id')->nullable()->after('payment_term_id');
            $table->decimal('credit_limit', 14, 2)->default(0)->after('pricelist_id');
            $table->json('tags')->nullable()->after('credit_limit');
            $table->text('notes')->nullable()->after('tags');
            $table->text('avatar_url')->nullable()->after('notes');
        });

        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->foreignId('sales_team_id')->nullable()->after('salesperson_id')->constrained('sales_teams')->nullOnDelete();
            $table->foreignId('payment_term_id')->nullable()->after('payment_terms')->constrained('payment_terms')->nullOnDelete();
            $table->foreignId('fiscal_position_id')->nullable()->after('payment_term_id')->constrained('fiscal_positions')->nullOnDelete();
            $table->string('invoicing_policy', 24)->default('ordered')->after('fiscal_position_id');
            $table->string('invoice_status', 24)->default('nothing')->after('invoicing_policy');
            $table->string('utm_campaign', 80)->nullable()->after('source');
            $table->string('utm_medium', 80)->nullable()->after('utm_campaign');
            $table->string('utm_source', 80)->nullable()->after('utm_medium');
            $table->string('signed_by', 120)->nullable()->after('note');
            $table->timestamp('signed_at')->nullable()->after('signed_by');
            $table->json('optional_lines')->nullable()->after('signed_at');
            $table->unsignedBigInteger('template_id')->nullable()->after('optional_lines');
            $table->decimal('margin_total', 14, 2)->default(0)->after('amount_total');
        });

        Schema::table('sale_order_lines', function (Blueprint $table): void {
            $table->string('uom_name', 32)->default('Units')->after('product_uom_qty');
            $table->decimal('qty_invoiced', 12, 2)->default(0)->after('qty_delivered');
            $table->decimal('purchase_cost', 12, 2)->default(0)->after('price_unit');
            $table->decimal('margin', 14, 2)->default(0)->after('purchase_cost');
            $table->unsignedBigInteger('tax_id')->nullable()->after('tax_rate');
            $table->string('display_type', 16)->default('line')->after('tax_id');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE invoices ALTER COLUMN sale_order_id DROP NOT NULL');
        } else {
            Schema::table('invoices', function (Blueprint $table): void {
                $table->unsignedBigInteger('sale_order_id')->nullable()->change();
            });
        }

        Schema::table('invoices', function (Blueprint $table): void {
            $table->string('move_type', 24)->default('out_invoice')->after('name');
            $table->unsignedBigInteger('purchase_order_id')->nullable()->after('sale_order_id');
            $table->string('purchase_order_ref', 48)->nullable()->after('purchase_order_id');
            $table->foreignId('journal_id')->nullable()->after('partner_id')->constrained('journals')->nullOnDelete();
            $table->foreignId('payment_term_id')->nullable()->after('journal_id')->constrained('payment_terms')->nullOnDelete();
            $table->string('payment_state', 24)->default('not_paid')->after('state');
            $table->string('currency', 8)->default('USD')->after('payment_state');
            $table->string('three_way_match', 24)->default('na')->after('payment_method');
            $table->unsignedBigInteger('reversed_entry_id')->nullable()->after('three_way_match');
            $table->json('lines')->nullable()->after('reversed_entry_id');
            $table->text('notes')->nullable()->after('lines');
        });

        Schema::create('payments', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 48)->unique();
            $table->foreignId('invoice_id')->nullable()->constrained('invoices')->nullOnDelete();
            $table->foreignId('partner_id')->constrained('partners')->cascadeOnDelete();
            $table->foreignId('journal_id')->nullable()->constrained('journals')->nullOnDelete();
            $table->string('payment_type', 16)->default('inbound'); // inbound | outbound
            $table->string('payment_method', 40)->default('bank_transfer');
            $table->decimal('amount', 14, 2)->default(0);
            $table->string('currency', 8)->default('USD');
            $table->date('payment_date');
            $table->string('memo', 160)->nullable();
            $table->string('state', 24)->default('posted');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('journal_id');
            $table->dropConstrainedForeignId('payment_term_id');
            $table->dropColumn([
                'move_type', 'purchase_order_id', 'purchase_order_ref',
                'payment_state', 'currency', 'three_way_match', 'reversed_entry_id', 'lines', 'notes',
            ]);
        });
        Schema::table('sale_order_lines', function (Blueprint $table): void {
            $table->dropColumn(['uom_name', 'qty_invoiced', 'purchase_cost', 'margin', 'tax_id', 'display_type']);
        });
        Schema::table('sale_orders', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('sales_team_id');
            $table->dropConstrainedForeignId('payment_term_id');
            $table->dropConstrainedForeignId('fiscal_position_id');
            $table->dropColumn([
                'invoicing_policy', 'invoice_status', 'utm_campaign', 'utm_medium',
                'utm_source', 'signed_by', 'signed_at', 'optional_lines', 'template_id', 'margin_total',
            ]);
        });
        Schema::table('partners', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('payment_term_id');
            $table->dropColumn(['partner_type', 'vat', 'street', 'zip', 'pricelist_id', 'credit_limit', 'tags', 'notes', 'avatar_url']);
        });
        Schema::dropIfExists('mail_templates');
        Schema::dropIfExists('fiscal_positions');
        Schema::dropIfExists('currencies');
        Schema::dropIfExists('journals');
        Schema::dropIfExists('payment_terms');
        Schema::dropIfExists('taxes');
        Schema::dropIfExists('sales_teams');
    }
};
