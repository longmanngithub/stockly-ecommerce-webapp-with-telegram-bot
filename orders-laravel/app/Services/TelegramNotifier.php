<?php

namespace App\Services;

use App\Models\MailMessage;
use App\Models\Partner;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

final class TelegramNotifier
{
    /**
     * Build a Telegram Mini App button when FRONTEND_URL uses HTTPS.
     * Returns null in local HTTP mode because Telegram rejects non-HTTPS web_app URLs.
     */
    public static function buildWebAppButton(string $label, string $path = '/'): ?array
    {
        $base = rtrim((string) config('app.frontend_url', ''), '/');
        if (!str_starts_with(strtolower($base), 'https://')) {
            return null;
        }
        $normalized = str_starts_with($path, '/') ? $path : '/' . $path;
        return [
            'text' => $label,
            'web_app' => ['url' => $base . $normalized],
        ];
    }

    public function send(string $chatId, string $subject, string $message, ?int $orderId = null, array $buttons = []): void
    {
        $token = IntegrationsClient::secret('telegram', 'bot_token', (string) config('services.telegram.token'));
        $status = 'logged';
        $isTesting = app()->environment('testing') || defined('PHPUNIT_COMPOSER_INSTALL');
        $allowSend = !$isTesting || self::hasHttpFakeStubs();

        if ($allowSend && $token !== '' && $chatId !== '') {
            try {
                $payload = [
                    'chat_id' => $chatId,
                    'text' => $message,
                    'parse_mode' => 'HTML',
                ];
                if (!empty($buttons)) {
                    $payload['reply_markup'] = ['inline_keyboard' => $buttons];
                }
                $res = Http::timeout(4)->post("https://api.telegram.org/bot{$token}/sendMessage", $payload);
                $status = $res->successful() ? 'sent' : 'failed';
            } catch (\Throwable $e) {
                Log::warning('Telegram send failed', ['error' => DataMasker::maskSecretInText($e->getMessage())]);
                $status = 'failed';
            }
        }

        MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $orderId,
            'channel' => 'telegram',
            'recipient' => $chatId !== '' ? $chatId : 'telegram-unconfigured',
            'subject' => $subject,
            'body' => $message,
            'status' => $status,
        ]);
    }

    /**
     * Resolve verified staff Telegram chat IDs.
     * Active staff users linked to a partner with telegram_chat_id are included automatically.
     * Configured admin_chat_ids are strictly filtered so non-staff customer chats never receive ops alerts.
     *
     * @return string[]
     */
    public function resolveVerifiedStaffChatIds(): array
    {
        $recipients = [];

        // 1. Collect Telegram chat IDs belonging to active staff accounts
        try {
            $activeStaff = User::query()
                ->where('is_active', true)
                ->with(['partner', 'roles'])
                ->get();

            foreach ($activeStaff as $user) {
                if (!$user->isStaff()) {
                    continue;
                }
                $cid = trim((string) ($user->partner?->telegram_chat_id ?? ''));
                if ($cid === '' && $user->email) {
                    $cid = trim((string) (Partner::where('email', $user->email)->value('telegram_chat_id') ?? ''));
                }
                if ($cid !== '') {
                    $recipients[$cid] = $cid;
                }
            }
        } catch (\Throwable) {
            // Fall through safely in isolated environments without DB tables
        }

        // 2. Validate explicitly configured admin_chat_ids against linked accounts
        $rawAdmins = IntegrationsClient::publicVal('telegram', 'admin_chat_ids', '');
        $configured = $rawAdmins !== ''
            ? array_values(array_filter(array_map('trim', explode(',', $rawAdmins))))
            : (array) config('services.telegram.admin_chat_ids', []);

        foreach ($configured as $rawId) {
            $cid = trim((string) $rawId);
            if ($cid === '') {
                continue;
            }
            if (isset($recipients[$cid])) {
                continue;
            }
            if ($this->isCustomerOnlyChat($cid)) {
                continue;
            }
            // Only allow unlinked group/channel IDs (negative IDs) or direct staff chat IDs
            if (str_starts_with($cid, '-') || !$this->hasAnyPartnerRecord($cid)) {
                $recipients[$cid] = $cid;
            }
        }

        return array_values($recipients);
    }

    private function isCustomerOnlyChat(string $chatId): bool
    {
        try {
            $partners = Partner::where('telegram_chat_id', $chatId)->get(['id', 'email']);
            if ($partners->isEmpty()) {
                return false;
            }
            foreach ($partners as $partner) {
                $users = User::query()
                    ->where(function ($q) use ($partner): void {
                        $q->where('partner_id', $partner->id);
                        if ($partner->email) {
                            $q->orWhere('email', $partner->email);
                        }
                    })
                    ->with('roles')
                    ->get();

                if ($users->isEmpty()) {
                    // Partner exists without any staff user (e.g. customer who placed a Telegram/guest order)
                    return true;
                }
                $hasActiveStaff = $users->contains(fn (User $u) => $u->is_active && $u->isStaff());
                if (!$hasActiveStaff) {
                    return true;
                }
            }
            return false;
        } catch (\Throwable) {
            return false;
        }
    }

    private function hasAnyPartnerRecord(string $chatId): bool
    {
        try {
            return Partner::where('telegram_chat_id', $chatId)->exists();
        } catch (\Throwable) {
            return false;
        }
    }

    private static function hasHttpFakeStubs(): bool
    {
        try {
            $factory = Http::getFacadeRoot();
            $prop = new \ReflectionProperty($factory, 'stubCallbacks');
            $prop->setAccessible(true);
            $stubs = $prop->getValue($factory);
            return $stubs instanceof \Illuminate\Support\Collection && $stubs->isNotEmpty();
        } catch (\Throwable) {
            return false;
        }
    }

    public function notifyAdmins(string $subject, string $message, ?int $orderId = null, array $buttons = []): void
    {
        $admins = $this->resolveVerifiedStaffChatIds();
        if (empty($admins)) {
            MailMessage::create([
                'model' => 'sale.order',
                'res_id' => $orderId,
                'channel' => 'telegram',
                'recipient' => 'admin-broadcast',
                'subject' => $subject,
                'body' => $message,
                'status' => 'logged',
            ]);
            return;
        }

        foreach ($admins as $chatId) {
            $this->send((string) $chatId, $subject, $message, $orderId, $buttons);
        }
    }
}
