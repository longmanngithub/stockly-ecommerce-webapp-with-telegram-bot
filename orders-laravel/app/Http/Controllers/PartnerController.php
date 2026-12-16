<?php

namespace App\Http\Controllers;

use App\Models\Partner;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\DataMasker;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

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

        $masked = $query->get()->map(fn (Partner $p) => DataMasker::maskPartner($p, false))->values();

        return response()->json(['data' => $masked]);
    }

    public function show(int $id, Request $request): JsonResponse
    {
        $partner = Partner::withCount(['orders', 'invoices', 'leads'])->findOrFail($id);

        if ($request->boolean('unmask')) {
            if (!$this->canUnmaskPii($request)) {
                return response()->json([
                    'error' => 'forbidden',
                    'message' => 'Missing orders.write or users.manage permission to unmask customer PII.',
                ], 403);
            }

            /** @var User|null $authUser */
            $authUser = $request->attributes->get('auth_user');
            if ($authUser) {
                AuditLogger::record('partner.pii_unmasked', 'partner', (string) $partner->id, [
                    'path' => $request->path(),
                ], $authUser, $request);
            }

            return response()->json(DataMasker::maskPartner($partner, true));
        }

        return response()->json(DataMasker::maskPartner($partner, false));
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

        return response()->json(DataMasker::maskPartner($partner->loadCount(['orders', 'invoices']), false), 201);
    }

    public function update(int $id, Request $request): JsonResponse
    {
        $partner = Partner::findOrFail($id);
        $input = $request->all();
        foreach (['email', 'phone', 'street', 'zip', 'vat'] as $piiField) {
            if (array_key_exists($piiField, $input) && DataMasker::isMaskedValue($input[$piiField])) {
                unset($input[$piiField]);
            }
        }

        $data = Validator::make($input, [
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
        ])->validate();

        if (isset($data['country_code'])) {
            $data['country_code'] = strtoupper($data['country_code']);
        }
        $partner->update($data);

        return response()->json(DataMasker::maskPartner($partner->fresh()->loadCount(['orders', 'invoices']), false));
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
            'partner' => DataMasker::maskPartner($partner, false),
        ]);
    }

    private function canUnmaskPii(Request $request): bool
    {
        if ($request->attributes->get('is_internal_service') === true) {
            return true;
        }
        /** @var User|null $authUser */
        $authUser = $request->attributes->get('auth_user');
        if (!$authUser || !$authUser->isStaff()) {
            return false;
        }

        return $authUser->hasPermission('users.manage')
            || $authUser->hasPermission('orders.write')
            || $authUser->hasPermission('contacts.write');
    }
}
