<?php

namespace App\Jobs;

use App\Models\MailMessage;
use App\Models\SaleOrder;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class SendOrderConfirmationEmail implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly SaleOrder $order)
    {
    }

    public function handle(): void
    {
        $order = $this->order->loadMissing('partner', 'lines');
        $email = $order->partner?->email ?? 'customer@example.com';

        MailMessage::create([
            'model' => 'sale.order',
            'res_id' => $order->id,
            'channel' => 'email',
            'recipient' => $email,
            'subject' => "Order Confirmation: {$order->name}",
            'body' => sprintf(
                "Hello %s,\n\nYour order %s has been confirmed for a total of $%.2f USD.\nItems: %d",
                $order->partner?->name ?? 'Customer',
                $order->name,
                $order->amount_total,
                $order->lines->count()
            ),
            'status' => 'sent',
        ]);
    }
}
