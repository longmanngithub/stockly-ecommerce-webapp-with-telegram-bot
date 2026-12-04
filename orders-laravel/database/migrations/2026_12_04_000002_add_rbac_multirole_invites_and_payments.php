<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        if (!Schema::hasColumn('roles', 'color')) {
            Schema::table('roles', function (Blueprint $table): void {
                $table->string('color', 16)->default('#2563EB')->after('description');
            });
        }

        if (!Schema::hasTable('user_roles')) {
            Schema::create('user_roles', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('role_id')->constrained('roles')->cascadeOnDelete();
                $table->timestamps();
                $table->unique(['user_id', 'role_id']);
            });
        }

        if (!Schema::hasTable('staff_invitations')) {
            Schema::create('staff_invitations', function (Blueprint $table): void {
                $table->id();
                $table->string('token_hash', 64)->unique();
                $table->string('email', 160);
                $table->string('name', 120);
                $table->string('primary_role', 40)->default('viewer');
                $table->json('role_ids');
                $table->foreignId('invited_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->foreignId('accepted_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('accepted_at')->nullable();
                $table->timestamp('expires_at');
                $table->timestamps();
                $table->index(['email', 'accepted_at']);
            });
        }

        if (!Schema::hasTable('telegram_login_requests')) {
            Schema::create('telegram_login_requests', function (Blueprint $table): void {
                $table->id();
                $table->string('token', 64)->unique();
                $table->string('status', 24)->default('pending'); // pending | approved | denied | consumed
                $table->string('telegram_chat_id', 64)->nullable();
                $table->string('telegram_username', 64)->nullable();
                $table->string('telegram_name', 120)->nullable();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('approved_at')->nullable();
                $table->timestamp('expires_at');
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('payment_transactions')) {
            Schema::create('payment_transactions', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('sale_order_id')->constrained('sale_orders')->cascadeOnDelete();
                $table->string('provider', 24); // stripe | cutluy
                $table->string('provider_payment_id', 128)->nullable();
                $table->string('status', 24)->default('pending'); // pending | scanned | paid | expired | failed
                $table->decimal('amount', 14, 2);
                $table->string('currency', 8)->default('USD');
                $table->text('checkout_url')->nullable();
                $table->text('qr_string')->nullable();
                $table->string('idempotency_key', 128)->unique();
                $table->json('metadata')->nullable();
                $table->timestamp('paid_at')->nullable();
                $table->timestamps();
                $table->index(['provider', 'provider_payment_id']);
            });
        }

        if (!Schema::hasTable('webhook_events')) {
            Schema::create('webhook_events', function (Blueprint $table): void {
                $table->id();
                $table->string('provider', 24);
                $table->string('event_id', 128);
                $table->string('event_type', 64);
                $table->string('payment_id', 128)->nullable();
                $table->timestamp('processed_at');
                $table->timestamps();
                $table->unique(['provider', 'event_id']);
            });
        }

        if (!Schema::hasColumn('sale_orders', 'payment_state')) {
            Schema::table('sale_orders', function (Blueprint $table): void {
                $table->string('payment_state', 24)->default('paid')->after('invoice_status');
            });
        }

        // Backfill system role colors & user_roles pivot for existing accounts
        $colors = [
            'super_admin' => '#EA580C',
            'admin' => '#D71921',
            'sales_manager' => '#2563EB',
            'salesman' => '#0EA5E9',
            'inventory_manager' => '#10B981',
            'inventory_user' => '#14B8A6',
            'purchasing_manager' => '#8B5CF6',
            'viewer' => '#64748B',
            'customer' => '#16A34A',
        ];
        foreach ($colors as $slug => $hex) {
            DB::table('roles')->where('slug', $slug)->update(['color' => $hex]);
        }

        $rolesBySlug = DB::table('roles')->pluck('id', 'slug');
        $now = now();
        foreach (DB::table('users')->get(['id', 'role', 'custom_role_id']) as $u) {
            $targetRoleId = $u->custom_role_id ?: ($rolesBySlug[$u->role] ?? null);
            if ($targetRoleId) {
                DB::table('user_roles')->updateOrInsert(
                    ['user_id' => $u->id, 'role_id' => $targetRoleId],
                    ['created_at' => $now, 'updated_at' => $now]
                );
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('sale_orders', 'payment_state')) {
            Schema::table('sale_orders', function (Blueprint $table): void {
                $table->dropColumn('payment_state');
            });
        }
        Schema::dropIfExists('webhook_events');
        Schema::dropIfExists('payment_transactions');
        Schema::dropIfExists('telegram_login_requests');
        Schema::dropIfExists('staff_invitations');
        Schema::dropIfExists('user_roles');
        if (Schema::hasColumn('roles', 'color')) {
            Schema::table('roles', function (Blueprint $table): void {
                $table->dropColumn('color');
            });
        }
    }
};
