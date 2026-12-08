<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'sku' => ['required_without_all:lines,template_id', 'string', 'max:40'],
            'quantity' => ['required_without_all:lines,template_id', 'integer', 'min:1', 'max:1000'],
            'lines' => Rule::when(
                empty($this->input('template_id')) && empty($this->input('sku')),
                ['required', 'array', 'min:1', 'max:50'],
                ['nullable', 'array', 'max:50']
            ),
            'lines.*.sku' => ['required_with:lines', 'string', 'max:40'],
            'lines.*.quantity' => ['required_with:lines', 'numeric', 'min:0.01', 'max:1000'],
            'lines.*.discount' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'lines.*.tax_id' => ['nullable', 'integer', 'exists:taxes,id'],
            'lines.*.uom_name' => ['nullable', 'string', 'max:32'],
            'lines.*.display_type' => ['nullable', 'string', 'in:line,section,note'],
            'partner_id' => ['nullable', 'integer', 'exists:partners,id'],
            'pricelist_id' => ['nullable', 'integer', 'min:1'],
            'template_id' => ['nullable', 'integer', 'exists:quotation_templates,id'],
            'sales_team_id' => ['nullable', 'integer', 'exists:sales_teams,id'],
            'opportunity_id' => ['nullable', 'integer', 'exists:crm_leads,id'],
            'payment_term_id' => ['nullable', 'integer', 'exists:payment_terms,id'],
            'fiscal_position_id' => ['nullable', 'integer', 'exists:fiscal_positions,id'],
            'invoicing_policy' => ['nullable', 'string', 'in:ordered,delivered'],
            'payment_terms' => ['nullable', 'string', 'max:64'],
            'client_order_ref' => ['nullable', 'string', 'max:80'],
            'validity_date' => ['nullable', 'date'],
            'utm_campaign' => ['nullable', 'string', 'max:80'],
            'utm_medium' => ['nullable', 'string', 'max:80'],
            'utm_source' => ['nullable', 'string', 'max:80'],
            'optional_lines' => ['nullable', 'array'],
            'auto_confirm' => ['nullable', 'boolean'],
            'payment_state' => ['nullable', 'string', 'in:unpaid,pending,paid'],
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
