<?php

namespace App\Http\Controllers;

use App\Models\Currency;
use App\Models\FiscalPosition;
use App\Models\Journal;
use App\Models\MailTemplate;
use App\Models\PaymentTerm;
use App\Models\SalesTeam;
use App\Models\Tax;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AccountingConfigController extends Controller
{
    public function listSalesTeams(): JsonResponse
    {
        return response()->json(['data' => SalesTeam::orderBy('id')->get()]);
    }

    public function storeSalesTeam(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'invoiced_target' => ['nullable', 'numeric', 'min:0'],
        ]);
        return response()->json(SalesTeam::create($data + ['active' => true]), 201);
    }

    public function listTaxes(): JsonResponse
    {
        return response()->json(['data' => Tax::orderBy('id')->get()]);
    }

    public function storeTax(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'type_tax_use' => ['nullable', 'string', 'in:sale,purchase,none'],
            'amount_type' => ['nullable', 'string', 'in:percent,fixed'],
            'amount' => ['required', 'numeric', 'min:0', 'max:100'],
        ]);
        return response()->json(Tax::create($data + ['active' => true]), 201);
    }

    public function listPaymentTerms(): JsonResponse
    {
        return response()->json(['data' => PaymentTerm::orderBy('days')->get()]);
    }

    public function storePaymentTerm(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'days' => ['required', 'integer', 'min:0', 'max:365'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        return response()->json(PaymentTerm::create($data + ['active' => true]), 201);
    }

    public function listJournals(): JsonResponse
    {
        return response()->json(['data' => Journal::orderBy('id')->get()]);
    }

    public function storeJournal(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'code' => ['required', 'string', 'max:16', 'unique:journals,code'],
            'type' => ['required', 'string', 'in:sale,purchase,bank,cash,general'],
            'currency' => ['nullable', 'string', 'max:8'],
        ]);
        return response()->json(Journal::create([
            'name' => $data['name'],
            'code' => strtoupper($data['code']),
            'type' => $data['type'],
            'currency' => strtoupper($data['currency'] ?? 'USD'),
            'active' => true,
        ]), 201);
    }

    public function listCurrencies(): JsonResponse
    {
        return response()->json(['data' => Currency::orderBy('id')->get()]);
    }

    public function storeCurrency(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:8'],
            'name' => ['required', 'string', 'max:64'],
            'symbol' => ['nullable', 'string', 'max:8'],
            'rate' => ['required', 'numeric', 'min:0.0001'],
        ]);
        $curr = Currency::updateOrCreate(
            ['code' => strtoupper($data['code'])],
            ['name' => $data['name'], 'symbol' => $data['symbol'] ?? '$', 'rate' => $data['rate'], 'active' => true]
        );
        return response()->json($curr, 201);
    }

    public function listFiscalPositions(): JsonResponse
    {
        return response()->json(['data' => FiscalPosition::orderBy('id')->get()]);
    }

    public function storeFiscalPosition(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'tax_rate_override' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'auto_apply' => ['nullable', 'boolean'],
        ]);
        return response()->json(FiscalPosition::create($data + ['active' => true]), 201);
    }

    public function listMailTemplates(): JsonResponse
    {
        return response()->json(['data' => MailTemplate::orderBy('id')->get()]);
    }

    public function storeMailTemplate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'model' => ['nullable', 'string', 'max:48'],
            'subject' => ['required', 'string', 'max:200'],
            'body' => ['required', 'string', 'max:4000'],
        ]);
        return response()->json(MailTemplate::create($data + ['active' => true]), 201);
    }
}
