<?php

namespace App\Http\Controllers;

use App\Models\Partner;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Partner::withCount(['orders', 'invoices', 'leads'])->orderBy('id');
        if ($type = trim((string) $request->query('partner_type', ''))) {
            $query->where(function ($q) use ($type) {
                $q->where('partner_type', $type)->orWhere('partner_type', 'both');
            });
        }
        if ($search = trim((string) $request->query('search', ''))) {
            $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower($search));
            $query->where(function ($q) use ($escaped) {
                $q->whereRaw('LOWER(name) LIKE ?', ["%{$escaped}%"])
                  ->orWhereRaw('LOWER(COALESCE(email, \'\')) LIKE ?', ["%{$escaped}%"])
                  ->orWhereRaw('LOWER(COALESCE(city, \'\')) LIKE ?', ["%{$escaped}%"])
                  ->orWhereRaw('LOWER(COALESCE(vat, \'\')) LIKE ?', ["%{$escaped}%"]);
            });
        }

        return response()->json(['data' => $query->get()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'city' => ['nullable', 'string', 'max:80'],
            'street' => ['nullable', 'string', 'max:160'],
            'zip' => ['nullable', 'string', 'max:24'],
            'segment' => ['nullable', 'string', 'in:women,men,vip'],
            'partner_type' => ['nullable', 'string', 'in:customer,vendor,both'],
            'vat' => ['nullable', 'string', 'max:48'],
            'payment_term_id' => ['nullable', 'integer', 'exists:payment_terms,id'],
            'pricelist_id' => ['nullable', 'integer', 'min:1'],
            'credit_limit' => ['nullable', 'numeric', 'min:0'],
            'tags' => ['nullable', 'array'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
            'is_company' => ['nullable', 'boolean'],
        ]);

        $partner = Partner::create($data + [
            'country_code' => strtoupper($data['country_code'] ?? 'US'),
            'segment' => $data['segment'] ?? 'women',
            'partner_type' => $data['partner_type'] ?? 'customer',
        ]);

        return response()->json($partner->loadCount(['orders', 'invoices']), 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        $partner = Partner::findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'city' => ['nullable', 'string', 'max:80'],
            'street' => ['nullable', 'string', 'max:160'],
            'zip' => ['nullable', 'string', 'max:24'],
            'segment' => ['nullable', 'string', 'in:women,men,vip'],
            'partner_type' => ['nullable', 'string', 'in:customer,vendor,both'],
            'vat' => ['nullable', 'string', 'max:48'],
            'payment_term_id' => ['nullable', 'integer', 'exists:payment_terms,id'],
            'pricelist_id' => ['nullable', 'integer', 'min:1'],
            'credit_limit' => ['nullable', 'numeric', 'min:0'],
            'tags' => ['nullable', 'array'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'avatar_url' => ['nullable', 'string', 'max:512'],
            'is_company' => ['nullable', 'boolean'],
            'active' => ['nullable', 'boolean'],
        ]);
        if (isset($data['country_code'])) {
            $data['country_code'] = strtoupper($data['country_code']);
        }
        $partner->update($data);

        return response()->json($partner->fresh()->loadCount(['orders', 'invoices']));
    }

    public function destroy(int $id): JsonResponse
    {
        $partner = Partner::findOrFail($id);
        $partner->active = false;
        $partner->save();

        return response()->json(['archived' => true, 'id' => $id]);
    }

    public function linkTelegram(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:120'],
            'telegram_chat_id' => ['required', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
        ]);

        $partner = Partner::where('email', $data['email'])->first();
        if (!$partner) {
            $partner = Partner::create([
                'name' => explode('@', $data['email'])[0],
                'email' => $data['email'],
                'country_code' => 'US',
                'segment' => 'women',
            ]);
        } elseif ($partner->telegram_chat_id !== null && $partner->telegram_chat_id !== $data['telegram_chat_id']) {
            return response()->json([
                'error' => 'already_linked',
                'message' => 'This customer email is already bound to another Telegram chat.',
            ], 409);
        }

        $partner->telegram_chat_id = $data['telegram_chat_id'];
        if (!empty($data['telegram_username'])) {
            $partner->telegram_username = $data['telegram_username'];
        }
        $partner->save();

        // Also link any existing staff or customer User sharing this email so roles propagate automatically
        if ($user = User::whereRaw('LOWER(email) = ?', [strtolower($data['email'])])->first()) {
            if (!$user->partner_id) {
                $user->partner_id = $partner->id;
                $user->save();
            }
            $user->invalidateRbacCache();
        }

        return response()->json([
            'linked' => true,
            'partner' => $partner,
        ]);
    }
}
