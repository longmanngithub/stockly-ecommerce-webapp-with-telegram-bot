<?php

namespace App\Services;

use App\Models\MailMessage;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

final class TelegramNotifier
{
    public function send(string $chatId, string $subject, string $message, ?int $orderId = null): void
    {
        $token = (string) config('services.telegram.token');
        $status = 'logged';

        if ($token !== '' && $chatId !== '') {
            try {
                $res = Http::timeout(4)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                    'chat_id' => $chatId,
                    'text' => $message,
                    'parse_mode' => 'HTML',
                ]);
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

    public function notifyAdmins(string $subject, string $message, ?int $orderId = null): void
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
            $this->send((string) $chatId, $subject, $message, $orderId);
        }
    }
}
