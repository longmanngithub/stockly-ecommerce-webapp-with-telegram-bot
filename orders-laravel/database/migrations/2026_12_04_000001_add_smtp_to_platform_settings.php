<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->boolean('smtp_enabled')->default(false);
            $table->string('smtp_host')->default('smtp.gmail.com');
            $table->unsignedInteger('smtp_port')->default(587);
            $table->string('smtp_encryption', 16)->default('tls');
            $table->string('smtp_username')->nullable();
            $table->text('smtp_password_enc')->nullable();
            $table->string('smtp_from_address')->nullable();
            $table->string('smtp_from_name')->default('Stockly');
        });
    }

    public function down(): void
    {
        Schema::table('platform_settings', function (Blueprint $table): void {
            $table->dropColumn([
                'smtp_enabled',
                'smtp_host',
                'smtp_port',
                'smtp_encryption',
                'smtp_username',
                'smtp_password_enc',
                'smtp_from_address',
                'smtp_from_name',
            ]);
        });
    }
};
