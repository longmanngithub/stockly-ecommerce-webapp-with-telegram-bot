<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Partner;
use App\Models\User;
use App\Services\TelegramNotifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TelegramNotificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_notify_admins_excludes_customer_chats_and_targets_active_staff_only(): void
    {
        $customerPartner = Partner::create([
            'name' => 'Retail Buyer',
            'email' => 'buyer@example.com',
            'telegram_chat_id' => '953814157',
            'country_code' => 'US',
            'segment' => 'men',
        ]);
        User::create([
            'name' => 'Retail Buyer',
            'email' => 'buyer@example.com',
            'password' => 'BuyerPass#2026!',
            'role' => UserRole::Customer,
            'partner_id' => $customerPartner->id,
            'is_active' => true,
        ]);

        $staffPartner = Partner::create([
            'name' => 'Store Admin',
            'email' => 'ops@stockly.local',
            'telegram_chat_id' => '777888999',
            'country_code' => 'US',
            'segment' => 'women',
        ]);
        User::create([
            'name' => 'Store Admin',
            'email' => 'ops@stockly.local',
            'password' => 'OpsAdminPass#2026!',
            'role' => UserRole::Admin,
            'partner_id' => $staffPartner->id,
            'is_active' => true,
        ]);

        // Even if the customer's chat ID was accidentally placed in TELEGRAM_ADMIN_CHAT_IDS,
        // notifyAdmins must exclude it and route ops alerts only to verified staff.
        config()->set('services.telegram.admin_chat_ids', ['953814157']);
        config()->set('services.telegram.token', '');

        $notifier = app(TelegramNotifier::class);
        $recipients = $notifier->resolveVerifiedStaffChatIds();

        $this->assertNotContains('953814157', $recipients);
        $this->assertContains('777888999', $recipients);

        $notifier->notifyAdmins('Admin New Order: SO00041', 'Test ops alert');

        $this->assertDatabaseHas('mail_messages', [
            'channel' => 'telegram',
            'recipient' => '777888999',
            'subject' => 'Admin New Order: SO00041',
        ]);
        $this->assertDatabaseMissing('mail_messages', [
            'channel' => 'telegram',
            'recipient' => '953814157',
            'subject' => 'Admin New Order: SO00041',
        ]);
    }
}
