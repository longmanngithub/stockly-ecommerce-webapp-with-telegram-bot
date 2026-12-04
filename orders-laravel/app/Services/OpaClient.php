<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;

/**
 * Evaluates coarse multi-role + fine-grained RBAC rules via Open Policy Agent (OPA),
 * with deterministic local evaluation fallback when OPA_URL is unset or unreachable.
 */
final class OpaClient
{
    /**
     * @param string[] $roles
     * @param string[] $rolesPermissions
     * @param string[] $grants
     * @param string[] $revokes
     * @return string[]
     */
    public function effectivePermissions(
        array $roles,
        array $rolesPermissions,
        array $grants,
        array $revokes,
        bool $isActive = true,
        ?int $partnerId = null
    ): array {
        $all = array_column(RbacCatalog::PERMISSIONS, 'key');
        $opaUrl = rtrim((string) config('services.opa.url', ''), '/');

        if ($opaUrl !== '') {
            try {
                $res = Http::timeout(1.5)->post("{$opaUrl}/v1/data/stockly/authz/effective_permissions", [
                    'input' => [
                        'all_permissions' => $all,
                        'user' => [
                            'roles' => array_values($roles),
                            'roles_permissions' => array_values($rolesPermissions),
                            'grants' => array_values($grants),
                            'revokes' => array_values($revokes),
                            'is_active' => $isActive,
                            'partner_id' => $partnerId,
                        ],
                    ],
                ]);
                if ($res->successful() && is_array($res->json('result'))) {
                    $perms = array_values(array_unique(array_map('strval', $res->json('result'))));
                    sort($perms);
                    return $perms;
                }
            } catch (\Throwable) {
                // Fall back deterministically if OPA container is starting or disabled in unit tests
            }
        }

        if (in_array('super_admin', $roles, true)) {
            sort($all);
            return $all;
        }

        $set = array_fill_keys($rolesPermissions, true);
        foreach ($grants as $g) {
            $set[$g] = true;
        }
        foreach ($revokes as $r) {
            unset($set[$r]);
        }
        $keys = array_keys($set);
        sort($keys);
        return $keys;
    }

    public function evaluate(
        string $action,
        array $roles,
        array $rolesPermissions,
        array $grants,
        array $revokes,
        bool $isActive = true,
        ?int $partnerId = null,
        ?int $ownerId = null
    ): bool {
        if (!$isActive) {
            return false;
        }

        $all = array_column(RbacCatalog::PERMISSIONS, 'key');
        $opaUrl = rtrim((string) config('services.opa.url', ''), '/');

        if ($opaUrl !== '') {
            try {
                $res = Http::timeout(1.5)->post("{$opaUrl}/v1/data/stockly/authz/allow", [
                    'input' => [
                        'action' => $action,
                        'all_permissions' => $all,
                        'user' => [
                            'roles' => array_values($roles),
                            'roles_permissions' => array_values($rolesPermissions),
                            'grants' => array_values($grants),
                            'revokes' => array_values($revokes),
                            'is_active' => $isActive,
                            'partner_id' => $partnerId,
                        ],
                        'resource' => [
                            'owner_id' => $ownerId,
                        ],
                    ],
                ]);
                if ($res->successful() && is_bool($res->json('result'))) {
                    return (bool) $res->json('result');
                }
            } catch (\Throwable) {
                // Local fallback below
            }
        }

        $effective = $this->effectivePermissions($roles, $rolesPermissions, $grants, $revokes, $isActive, $partnerId);
        if (in_array($action, $effective, true)) {
            return true;
        }

        if (
            in_array('customer', $roles, true) &&
            in_array($action, ['orders.read_own', 'orders.cancel_own', 'invoices.read_own'], true) &&
            $ownerId !== null &&
            $partnerId !== null &&
            $ownerId === $partnerId
        ) {
            return true;
        }

        return false;
    }
}
