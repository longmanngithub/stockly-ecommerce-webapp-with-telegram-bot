<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

final class AuditLogger
{
    public static function record(
        string $action,
        ?string $targetType = null,
        ?string $targetId = null,
        array $metadata = [],
        ?User $actor = null,
        ?Request $request = null,
    ): void {
        $req = $request ?? request();
        $user = $actor ?? ($req?->attributes->get('auth_user'));
        $isInternal = (bool) ($req?->attributes->get('is_internal_service') ?? false);

        AuditLog::create([
            'actor_user_id' => $user?->id,
            'actor_email' => $user?->email ?? ($isInternal ? 'internal-service@stockly.local' : null),
            'actor_role' => $user?->role?->value ?? ($isInternal ? 'service' : 'system'),
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'metadata' => $metadata,
            'ip_address' => $req?->ip(),
            'request_id' => $req?->attributes->get('request_id'),
            'created_at' => now(),
        ]);
    }
}
