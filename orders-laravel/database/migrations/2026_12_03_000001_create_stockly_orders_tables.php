<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role', 32)->default('customer');
            $table->unsignedBigInteger('partner_id')->nullable();
            $table->string('api_token', 80)->nullable()->unique();
        });

        Schema::create('partners', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('email')->nullable()->index();
            $table->string('phone', 40)->nullable();
            $table->string('country_code', 8)->default('US')->index();
            $table->string('city', 80)->nullable();
            $table->string('segment', 24)->default('women'); // e.g. women/men for retail demo
            $table->boolean('is_company')->default(false);
            $table->string('telegram_chat_id', 64)->nullable()->index();
            $table->string('telegram_username', 64)->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('sequences', function (Blueprint $table) {
            $table->id();
            $table->string('code', 64)->unique();
            $table->string('prefix', 16)->default('SO');
            $table->unsignedInteger('padding')->default(5);
            $table->unsignedBigInteger('number_next')->default(1);
            $table->unsignedInteger('number_increment')->default(1);
            $table->timestamps();
        });

        Schema::create('sale_orders', function (Blueprint $table) {
            $table->id();
            $table->string('name', 40)->unique(); // e.g. SO00001
            $table->foreignId('partner_id')->constrained('partners');
            $table->string('state', 24)->default('draft')->index();
            $table->boolean('locked')->default(false);
            $table->string('delivery_status', 24)->default('pending');
            $table->unsignedBigInteger('pricelist_id')->default(1);
            $table->string('currency', 8)->default('USD');
            $table->decimal('amount_untaxed', 14, 2)->default(0);
            $table->decimal('amount_tax', 14, 2)->default(0);
            $table->decimal('amount_total', 14, 2)->default(0);
            $table->string('picking_ref', 64)->nullable();
            $table->unsignedBigInteger('picking_id')->nullable();
            $table->string('source', 24)->default('web'); // web | telegram | api
            $table->string('idempotency_key', 128)->nullable()->unique();
            $table->text('note')->nullable();
            $table->timestamp('date_order')->nullable()->index();
            $table->timestamps();
        });

        Schema::create('sale_order_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('sale_orders')->cascadeOnDelete();
            $table->string('sku', 40)->index();
            $table->string('product_name');
            $table->string('category_name', 80)->default('General');
            $table->decimal('product_uom_qty', 14, 4);
            $table->decimal('qty_delivered', 14, 4)->default(0);
            $table->decimal('price_unit', 14, 2);
            $table->decimal('old_price', 14, 2)->default(0);
            $table->decimal('discount', 6, 2)->default(0);
            $table->decimal('tax_rate', 6, 2)->default(0);
            $table->decimal('price_subtotal', 14, 2);
            $table->decimal('price_tax', 14, 2)->default(0);
            $table->decimal('price_total', 14, 2);
            $table->timestamps();
        });

        Schema::create('mail_messages', function (Blueprint $table) {
            $table->id();
            $table->string('model', 64)->default('sale.order');
            $table->unsignedBigInteger('res_id')->nullable()->index();
            $table->string('channel', 24)->default('chatter'); // chatter | email | telegram
            $table->string('recipient', 128)->nullable();
            $table->string('subject');
            $table->text('body');
            $table->string('status', 24)->default('logged'); // logged | queued | sent | failed
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mail_messages');
        Schema::dropIfExists('sale_order_lines');
        Schema::dropIfExists('sale_orders');
        Schema::dropIfExists('sequences');
        Schema::dropIfExists('partners');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['role', 'partner_id', 'api_token']);
        });
    }
};
