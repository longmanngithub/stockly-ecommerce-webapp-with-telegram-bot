<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\AuthToken;
use App\Models\Partner;
use App\Models\Role;
use App\Models\StaffInvitation;
use App\Models\User;
use App\Rules\StrongPassword;
use App\Services\AuditLogger;
use App\Services\IntegrationsClient;
use App\Services\SmtpMailer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class StaffInvitationController extends Controller
{
    public function index(): JsonResponse
    {
        $rows = StaffInvitation::with('invitedBy')
            ->latest('id')
            ->limit(50)
            ->get()
            ->map(function (StaffInvitation $inv) {
                $roles = Role::whereIn('id', $inv->role_ids ?? [])->get(['id', 'slug', 'name', 'color']);
                return [
                    'id' => $inv->id,
                    'email' => $inv->email,
                    'name' => $inv->name,
                    'primary_role' => $inv->primary_role,
                    'roles' => $roles,
                    'invited_by' => $inv->invitedBy?->name,
                    'status' => $inv->accepted_at
                        ? 'accepted'
                        : ($inv->expires_at->isPast() ? 'expired' : 'pending'),
                    'accepted_at' => $inv->accepted_at?->toIso8601String(),
                    'expires_at' => $inv->expires_at->toIso8601String(),
                    'created_at' => $inv->created_at?->toIso8601String(),
                ];
            });

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email'],
            'role_ids' => ['required', 'array', 'min:1'],
            'role_ids.*' => ['integer', 'exists:roles,id'],
        ]);

        $roles = Role::whereIn('id', $data['role_ids'])->get();
        if ($roles->isEmpty()) {
            return response()->json(['error' => 'validation_error', 'message' => 'Select at least one valid role.'], 422);
        }

        if ($roles->contains(fn (Role $r) => $r->slug === UserRole::Customer->value)) {
            return response()->json([
                'error' => 'invalid_staff_role',
                'message' => 'Customer accounts cannot be created via staff invitations.',
            ], 422);
        }

        $actorRoleSlug = $actor
            ? ($actor->role === UserRole::SuperAdmin || $actor->highestPriorityRoleSlug() === 'super_admin'
                ? 'super_admin'
                : ($actor->role === UserRole::Admin || $actor->highestPriorityRoleSlug() === 'admin'
                    ? 'admin'
                    : $actor->highestPriorityRoleSlug()))
            : null;

        if (!$actor || !in_array($actorRoleSlug, ['super_admin', 'admin'], true)) {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only Super Administrators or Operations Administrators can invite staff accounts.',
            ], 403);
        }

        // Enforce inviter hierarchy: only Super Admin can invite Admin or Super Admin
        $includesAdminLevel = $roles->contains(fn (Role $r) => in_array($r->slug, ['super_admin', 'admin'], true));
        if ($includesAdminLevel && $actorRoleSlug !== 'super_admin') {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only a Super Administrator can invite Administrator accounts.',
            ], 403);
        }

        $primarySlug = 'viewer';
        foreach (['super_admin', 'admin', 'sales_manager', 'inventory_manager', 'purchasing_manager', 'salesman', 'inventory_user', 'viewer'] as $slug) {
            if ($roles->contains('slug', $slug)) {
                $primarySlug = $slug;
                break;
            }
        }

        $plainToken = bin2hex(random_bytes(24));
        $email = strtolower(trim($data['email']));

        $inv = StaffInvitation::create([
            'token_hash' => hash('sha256', $plainToken),
            'email' => $email,
            'name' => trim($data['name']),
            'primary_role' => $primarySlug,
            'role_ids' => $roles->pluck('id')->all(),
            'invited_by_user_id' => $actor?->id,
            'expires_at' => now()->addDays(7),
        ]);

        $frontendBase = rtrim((string) config('app.frontend_url', 'http://localhost:3000'), '/');
        $inviteUrl = "{$frontendBase}/invite?token=" . urlencode($plainToken);
        $botUsername = ltrim(IntegrationsClient::publicVal('telegram', 'bot_username', (string) config('services.telegram.bot_username', '')), '@');
        $tgInviteUrl = $botUsername ? "https://t.me/{$botUsername}?start=invite_{$plainToken}" : null;

        $roleList = $roles->pluck('name')->implode(', ');
        SmtpMailer::send(
            $email,
            'You Are Invited to Stockly Staff',
            "Hello {$inv->name},\n\n"
            . ($actor ? "{$actor->name} has invited you" : 'You have been invited')
            . " to join Stockly Staff with role(s): {$roleList}.\n\n"
            . "Accept via Web & set your password (valid for 7 days):\n{$inviteUrl}\n"
            . ($tgInviteUrl ? "\nOr open Telegram Bot to accept instantly:\n{$tgInviteUrl}\n" : '')
            . "\nIf you did not expect this invitation, you may ignore this email.",
            'res.users',
            $inv->id
        );

        AuditLogger::record('staff.invited', 'staff_invitation', (string) $inv->id, [
            'email' => $email,
            'roles' => $roles->pluck('slug')->all(),
        ], $actor, $request);

        return response()->json([
            'invitation' => [
                'id' => $inv->id,
                'email' => $inv->email,
                'name' => $inv->name,
                'primary_role' => $inv->primary_role,
                'roles' => $roles->map(fn (Role $r) => ['id' => $r->id, 'slug' => $r->slug, 'name' => $r->name, 'color' => $r->color]),
                'status' => 'pending',
                'expires_at' => $inv->expires_at->toIso8601String(),
            ],
            'invite_url' => $inviteUrl,
            'telegram_invite_url' => $tgInviteUrl,
        ], 201);
    }

    public function revoke(int $id, Request $request): JsonResponse
    {
        /** @var User|null $actor */
        $actor = $request->attributes->get('auth_user');
        $actorIsAdmin = $actor && (
            in_array($actor->role, [UserRole::SuperAdmin, UserRole::Admin], true)
            || in_array($actor->highestPriorityRoleSlug(), ['super_admin', 'admin'], true)
        );
        if (!$actorIsAdmin) {
            return response()->json([
                'error' => 'insufficient_privilege',
                'message' => 'Only Super Administrators or Operations Administrators can revoke staff invitations.',
            ], 403);
        }

        $inv = StaffInvitation::findOrFail($id);
        $inv->delete();
        AuditLogger::record('staff.invitation_revoked', 'staff_invitation', (string) $id, ['email' => $inv->email], $request->attributes->get('auth_user'), $request);
        return response()->json(['revoked' => true]);
    }

    public function verify(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'min:16']]);
        $inv = StaffInvitation::with('invitedBy')
            ->where('token_hash', hash('sha256', trim($data['token'])))
            ->first();

        if (!$inv || !$inv->isPendingValid()) {
            return response()->json([
                'valid' => false,
                'error' => 'invalid_invitation',
                'message' => 'This staff invitation is invalid, already accepted, or expired.',
            ], 422);
        }

        $roles = Role::whereIn('id', $inv->role_ids ?? [])->get(['id', 'slug', 'name', 'color']);
        return response()->json([
            'valid' => true,
            'email' => $inv->email,
            'name' => $inv->name,
            'inviter_name' => $inv->invitedBy?->name,
            'roles' => $roles,
            'expires_at' => $inv->expires_at->toIso8601String(),
        ]);
    }

    public function accept(Request $request): JsonResponse
    {
        $meta = $request->validate([
            'token' => ['required', 'string', 'min:16'],
        ]);

        $inv = StaffInvitation::where('token_hash', hash('sha256', trim($meta['token'])))->first();
        if (!$inv || !$inv->isPendingValid()) {
            return response()->json([
                'error' => 'invalid_invitation',
                'message' => 'This staff invitation is invalid, already accepted, or expired.',
            ], 422);
        }

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'password' => [
                'required',
                'string',
                'confirmed',
                new StrongPassword($inv->email, $request->input('name') ?? $inv->name),
            ],
        ]);

        $user = DB::transaction(function () use ($inv, $data) {
            $roles = Role::whereIn('id', $inv->role_ids ?? [])->get();
            $primaryEnum = UserRole::tryFrom($inv->primary_role) ?? UserRole::Viewer;
            $customRoleId = $roles->firstWhere('is_system', false)?->id;

            $user = User::where('email', $inv->email)->first();
            if ($user) {
                $user->name = trim((string) ($data['name'] ?? $user->name));
                $user->password = $data['password'];
                $user->role = $primaryEnum;
                $user->custom_role_id = $customRoleId;
                $user->is_active = true;
                $user->save();
            } else {
                $user = User::create([
                    'name' => trim((string) ($data['name'] ?? $inv->name)),
                    'email' => $inv->email,
                    'password' => $data['password'],
                    'role' => $primaryEnum,
                    'custom_role_id' => $customRoleId,
                    'is_active' => true,
                ]);
            }

            if ($roles->isNotEmpty()) {
                $user->roles()->sync($roles->pluck('id')->all());
            }

            $inv->accepted_at = now();
            $inv->accepted_by_user_id = $user->id;
            $inv->save();

            if ($user->partner_id) {
                $user->invalidateRbacCache();
            }

            return $user;
        });

        $user->invalidateRbacCache();

        $plain = 'stk_' . Str::random(56);
        $expiresAt = now()->addHours(24);
        AuthToken::create([
            'user_id' => $user->id,
            'name' => 'staff-invite-accept',
            'token_hash' => hash('sha256', $plain),
            'expires_at' => $expiresAt,
        ]);

        AuditLogger::record('staff.invitation_accepted', 'staff_invitation', (string) $inv->id, [
            'user_id' => $user->id,
            'email' => $user->email,
        ], $user, $request);

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role->value,
                'is_staff' => $user->isStaff(),
                'roles' => $user->roles()->get(['roles.id', 'roles.slug', 'roles.name', 'roles.color', 'roles.is_system']),
                'permissions' => $user->effectivePermissions(),
            ],
            'token' => $plain,
            'expires_at' => $expiresAt->toIso8601String(),
        ]);
    }

    /**
     * Allows accepting a staff invitation directly from Telegram Bot after `/start invite_<token>`.
     */
    public function acceptViaTelegram(Request $request): JsonResponse
    {
        $configuredSecret = trim((string) config('services.internal_secret', ''));
        $providedSecret = trim((string) $request->header('X-Internal-Secret', ''));
        if ($configuredSecret !== '' && !hash_equals($configuredSecret, $providedSecret)) {
            return response()->json(['error' => 'unauthorized'], 401);
        }

        $data = $request->validate([
            'token' => ['required', 'string', 'min:16'],
            'telegram_chat_id' => ['required', 'string', 'max:64'],
            'telegram_username' => ['nullable', 'string', 'max:64'],
            'telegram_name' => ['nullable', 'string', 'max:120'],
        ]);

        $inv = StaffInvitation::where('token_hash', hash('sha256', trim($data['token'])))->first();
        if (!$inv || !$inv->isPendingValid()) {
            return response()->json([
                'error' => 'invalid_invitation',
                'message' => 'This staff invitation is invalid, already accepted, or expired.',
            ], 422);
        }

        $user = DB::transaction(function () use ($inv, $data) {
            $roles = Role::whereIn('id', $inv->role_ids ?? [])->get();
            $primaryEnum = UserRole::tryFrom($inv->primary_role) ?? UserRole::Viewer;
            $customRoleId = $roles->firstWhere('is_system', false)?->id;

            $partner = Partner::where('telegram_chat_id', $data['telegram_chat_id'])->first()
                ?? Partner::where('email', $inv->email)->first();

            if (!$partner) {
                $partner = Partner::create([
                    'name' => $inv->name,
                    'email' => $inv->email,
                    'country_code' => 'US',
                    'telegram_chat_id' => $data['telegram_chat_id'],
                    'telegram_username' => $data['telegram_username'] ?? null,
                ]);
            } else {
                $partner->telegram_chat_id = $data['telegram_chat_id'];
                if (!empty($data['telegram_username'])) {
                    $partner->telegram_username = $data['telegram_username'];
                }
                if (!$partner->email || str_ends_with($partner->email, '@telegram.stockly.local')) {
                    $partner->email = $inv->email;
                }
                $partner->save();
            }

            $user = User::where('email', $inv->email)->first()
                ?? User::where('partner_id', $partner->id)->first();

            if ($user) {
                $user->email = $inv->email;
                $user->role = $primaryEnum;
                $user->custom_role_id = $customRoleId;
                $user->partner_id = $partner->id;
                $user->is_active = true;
                $user->save();
            } else {
                $user = User::create([
                    'name' => $inv->name,
                    'email' => $inv->email,
                    'password' => Str::random(32) . '!Aa1',
                    'role' => $primaryEnum,
                    'custom_role_id' => $customRoleId,
                    'partner_id' => $partner->id,
                    'is_active' => true,
                ]);
            }

            if ($roles->isNotEmpty()) {
                $user->roles()->sync($roles->pluck('id')->all());
            }

            $inv->accepted_at = now();
            $inv->accepted_by_user_id = $user->id;
            $inv->save();

            return $user;
        });

        $user->invalidateRbacCache();

        AuditLogger::record('staff.invitation_accepted_telegram', 'staff_invitation', (string) $inv->id, [
            'user_id' => $user->id,
            'telegram_chat_id' => $data['telegram_chat_id'],
        ], $user, $request);

        return response()->json([
            'accepted' => true,
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role->value,
                'roles' => $user->roles()->pluck('slug')->all(),
            ],
        ]);
    }
}
