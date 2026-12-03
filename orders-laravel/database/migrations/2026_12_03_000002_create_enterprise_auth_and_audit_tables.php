<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('auth_tokens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('name', 64)->default('web');
            $table->string('token_hash', 64)->unique();
            $table->timestamp('expires_at')->index();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('revoked_at')->nullable()->index();
            $table->timestamps();
        });

        Schema::create('telegram_login_codes', function (Blueprint $table) {
            $table->id();
            $table->string('code_hash', 64)->unique();
            $table->string('telegram_chat_id', 64)->index();
            $table->string('telegram_username', 64)->nullable();
            $table->string('telegram_name', 120)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('actor_user_id')->nullable()->index();
            $table->string('actor_email', 160)->nullable();
            $table->string('actor_role', 32)->default('system');
            $table->string('action', 64)->index();
            $table->string('target_type', 40)->nullable();
            $table->string('target_id', 64)->nullable();
            $table->json('metadata')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->string('request_id', 64)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        Schema::table('sale_orders', function (Blueprint $table) {
            $table->index(['state', 'date_order'], 'idx_sale_orders_state_date');
            $table->index(['partner_id', 'created_at'], 'idx_sale_orders_partner_created');
        });
    }

    public function down(): void
    {
        Schema::table('sale_orders', function (Blueprint $table) {
            $table->dropIndex('idx_sale_orders_state_date');
            $table->dropIndex('idx_sale_orders_partner_created');
        });
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('telegram_login_codes');
        Schema::dropIfExists('auth_tokens');
    }
};
