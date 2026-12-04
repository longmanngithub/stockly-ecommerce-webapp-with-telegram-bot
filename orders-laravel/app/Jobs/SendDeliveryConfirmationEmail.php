<?php

namespace App\Jobs;

use App\Models\SaleOrder;
use App\Services\SmtpMailer;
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
        $email = $order->partner?->email ?? '';

        SmtpMailer::send(
            $email,
            "Delivery Validated: {$order->name}",
            "Your Stockly order {$order->name} has been shipped and marked delivered.",
            'sale.order',
            $order->id,
        );
    }
}
