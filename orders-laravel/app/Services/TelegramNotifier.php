<?php

namespace App\Services;

use App\Models\MailMessage;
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
        $token = (string) config('services.telegram.token');
        $status = 'logged';

        if ($token !== '' && $chatId !== '') {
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
                Log::warning('Telegram send failed', ['error' => $e->getMessage()]);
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

    public function notifyAdmins(string $subject, string $message, ?int $orderId = null, array $buttons = []): void
    {
        $admins = config('services.telegram.admin_chat_ids', []);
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
