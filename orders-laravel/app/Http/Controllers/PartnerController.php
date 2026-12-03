<?php

namespace App\Http\Controllers;

use App\Models\Partner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerController extends Controller
{
    public function index(): JsonResponse
    {
        $partners = Partner::withCount('orders')->orderBy('id')->get();

        return response()->json(['data' => $partners]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'country_code' => ['nullable', 'string', 'max:8'],
            'city' => ['nullable', 'string', 'max:80'],
            'segment' => ['nullable', 'string', 'in:women,men,vip'],
            'is_company' => ['nullable', 'boolean'],
        ]);

        $partner = Partner::create($data + [
            'country_code' => strtoupper($data['country_code'] ?? 'US'),
            'segment' => $data['segment'] ?? 'women',
        ]);

        return response()->json($partner, 201);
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

        return response()->json([
            'linked' => true,
            'partner' => $partner,
        ]);
    }
}
