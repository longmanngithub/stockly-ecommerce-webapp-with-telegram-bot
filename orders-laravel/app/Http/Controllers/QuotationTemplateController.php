<?php

namespace App\Http\Controllers;

use App\Models\QuotationTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class QuotationTemplateController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'data' => QuotationTemplate::with('lines')->where('active', true)->orderBy('id')->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:500'],
            'validity_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.sku' => ['required', 'string', 'max:40'],
            'lines.*.product_name' => ['nullable', 'string', 'max:160'],
            'lines.*.quantity' => ['required', 'numeric', 'min:1'],
            'lines.*.price_unit' => ['nullable', 'numeric', 'min:0'],
        ]);

        $tpl = QuotationTemplate::create([
            'name' => $data['name'],
            'note' => $data['note'] ?? null,
            'validity_days' => $data['validity_days'] ?? 14,
            'active' => true,
        ]);

        foreach ($data['lines'] as $l) {
            $tpl->lines()->create([
                'sku' => strtoupper($l['sku']),
                'product_name' => $l['product_name'] ?? $l['sku'],
                'quantity' => $l['quantity'],
                'price_unit' => $l['price_unit'] ?? 0,
            ]);
        }

        return response()->json($tpl->load('lines'), 201);
    }

    public function destroy(int $id): JsonResponse
    {
        $tpl = QuotationTemplate::findOrFail($id);
        $tpl->delete();
        return response()->json(['deleted' => true]);
    }
}
