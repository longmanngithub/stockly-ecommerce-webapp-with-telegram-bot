<?php

namespace App\Jobs;

use App\Models\MailMessage;
use App\Models\SaleOrder;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class SendDeliveryConfirmationEmail implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly SaleOrder $order)
    {
    }

    public function handle(): void
    {
        $order = $this->order->loadMissing('partner');
        MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'email',
            'recipient' => $order->partner?->email ?? 'customer@example.com',
            'subject' => "Delivery Validated: {$order->name}",
            'body' => "Your Stockly order {$order->name} has been shipped and marked delivered.",
            'status' => 'sent',
        ]);
    }
}
