<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'sku' => ['required_without:lines', 'string', 'max:40'],
            'quantity' => ['required_without:lines', 'integer', 'min:1', 'max:1000'],
            'lines' => ['required_without:sku', 'array', 'min:1', 'max:50'],
            'lines.*.sku' => ['required_with:lines', 'string', 'max:40'],
            'lines.*.quantity' => ['required_with:lines', 'integer', 'min:1', 'max:1000'],
            'lines.*.discount' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'pricelist_id' => ['nullable', 'integer', 'min:1'],
            'auto_confirm' => ['nullable', 'boolean'],
            'source' => ['nullable', 'string', 'in:web,telegram,api'],
            'telegram_chat_id' => ['nullable', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'customer_email' => ['nullable', 'email', 'max:120'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
