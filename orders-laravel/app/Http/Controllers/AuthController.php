<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Partner;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

final class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'country_code' => ['nullable', 'string', 'max:8'],
        ]);

        $partner = Partner::firstOrCreate(
            ['email' => $data['email']],
            [
                'name' => $data['name'],
                'country_code' => strtoupper($data['country_code'] ?? 'US'),
            ]
        );

        $token = Str::random(60);
        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'role' => UserRole::Customer,
            'partner_id' => $partner->id,
            'api_token' => hash('sha256', $token),
        ]);

        return response()->json([
            'user' => $user->load('partner'),
            'token' => $token,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();
        if (!$user || !Hash::check($data['password'], $user->password)) {
            return response()->json(['error' => 'Invalid credentials'], 401);
        }

        $token = Str::random(60);
        $user->api_token = hash('sha256', $token);
        $user->save();

        return response()->json([
            'user' => $user->load('partner'),
            'token' => $token,
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $bearer = $request->bearerToken();
        if (!$bearer) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $user = User::with('partner')->where('api_token', hash('sha256', $bearer))->first();
        if (!$user) {
            return response()->json(['error' => 'Invalid token'], 401);
        }

        return response()->json(['user' => $user]);
    }
}
