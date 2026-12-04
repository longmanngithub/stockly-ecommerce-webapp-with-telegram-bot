<?php

namespace App\Jobs;

use App\Services\TelegramNotifier;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class SendTelegramNotificationJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        public readonly string $chatId,
        public readonly string $subject,
        public readonly string $message,
        public readonly bool $isAdminBroadcast = false,
        public readonly ?int $orderId = null,
        public readonly array $buttons = [],
    ) {
    }

    public function handle(TelegramNotifier $notifier): void
    {
        if ($this->isAdminBroadcast) {
            $notifier->notifyAdmins($this->subject, $this->message, $this->orderId, $this->buttons);
            return;
        }

        if ($this->chatId !== '') {
            $notifier->send($this->chatId, $this->subject, $this->message, $this->orderId, $this->buttons);
        }
    }
}
