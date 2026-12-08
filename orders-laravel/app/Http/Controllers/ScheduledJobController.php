<?php

namespace App\Http\Controllers;

use App\Jobs\SendTelegramNotificationJob;
use App\Models\AuthToken;
use App\Models\SaleOrder;
use App\Models\ScheduledJob;
use App\Services\AuditLogger;
use App\Services\CrmService;
use App\Services\TelegramNotifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

final class ScheduledJobController extends Controller
{
    public function index(): JsonResponse
    {
        $defaults = [
            ['code' => 'auto_replenish', 'name' => 'Auto-Replenishment Orderpoints Scanner', 'interval_minutes' => 60],
            ['code' => 'expire_quotations', 'name' => 'Expire Overdue Draft Quotations', 'interval_minutes' => 1440],
            ['code' => 'sync_analytics', 'name' => 'Sync Orders to Reporting Warehouse', 'interval_minutes' => 15],
            ['code' => 'cleanup_tokens', 'name' => 'Purge Expired Auth Tokens & Login Codes', 'interval_minutes' => 720],
            ['code' => 'crm_recompute_scoring', 'name' => 'Recompute CRM Predictive Lead Scores', 'interval_minutes' => 1440],
            ['code' => 'crm_auto_assign', 'name' => 'Auto-Assign Unassigned CRM Leads to Teams', 'interval_minutes' => 60],
        ];
        foreach ($defaults as $d) {
            ScheduledJob::firstOrCreate(['code' => $d['code']], $d);
        }

        return response()->json(['data' => ScheduledJob::orderBy('id')->get()]);
    }

    public function run(string $code, Request $request, CrmService $crm): JsonResponse
    {
        $job = ScheduledJob::where('code', $code)->firstOrFail();
        $secret = trim((string) config('services.internal_secret', ''));
        $output = '';
        $status = 'ok';

        try {
            if ($code === 'auto_replenish') {
                $invUrl = rtrim((string) config('services.inventory.url', ''), '/');
                $res = Http::baseUrl($invUrl)->timeout(5)
                    ->withHeaders($secret ? ['X-Internal-Secret' => $secret] : [])
                    ->post('/api/v1/replenishment/run');
                $itemsOrdered = (int) ($res->json('items_ordered') ?? 0);
                $output = "Generated {$itemsOrdered} replenishment lines";
                if ($itemsOrdered > 0) {
                    $pos = $res->json('purchase_orders') ?? [];
                    $lines = array_slice(array_map(
                        fn ($p) => '• <code>' . e($p['name'] ?? 'PO') . '</code> → ' . e($p['supplier_name'] ?? '') . ' ($' . number_format((float) ($p['amount_total'] ?? 0), 2) . ')',
                        is_array($pos) ? $pos : []
                    ), 0, 5);
                    $buttons = [[['text' => '📦 Inventory', 'callback_data' => '/admin_inventory']]];
                    if ($openErp = TelegramNotifier::buildWebAppButton('📊 Open Purchasing', '/purchasing')) {
                        $buttons[] = [$openErp];
                    }
                    SendTelegramNotificationJob::dispatch(
                        '',
                        "Auto-Replenishment: {$itemsOrdered} SKUs",
                        "🔄 <b>AUTO-REPLENISHMENT TRIGGERED</b>\n━━━━━━━━━━━━━━\n"
                        . "Lines generated: <b>{$itemsOrdered}</b>\n"
                        . implode("\n", $lines),
                        true,
                        null,
                        $buttons
                    );
                }
            } elseif ($code === 'expire_quotations') {
                $count = SaleOrder::where('state', 'draft')
                    ->whereNotNull('validity_date')
                    ->where('validity_date', '<', now()->toDateString())
                    ->update(['state' => 'cancel']);
                $output = "Cancelled {$count} expired quotations";
            } elseif ($code === 'sync_analytics') {
                $repUrl = rtrim((string) config('services.reports.url', ''), '/');
                if ($repUrl !== '') {
                    $res = Http::baseUrl($repUrl)->timeout(5)
                        ->withHeaders($secret ? ['X-Internal-Secret' => $secret] : [])
                        ->post('/api/reports/sync');
                    $output = 'Synced ' . (int) ($res->json('synced_orders') ?? 0) . ' orders';
                } else {
                    $output = 'Analytics service URL not configured';
                }
            } elseif ($code === 'cleanup_tokens') {
                $deleted = AuthToken::where('expires_at', '<', now())->delete();
                $output = "Purged {$deleted} expired tokens";
            } elseif ($code === 'crm_recompute_scoring') {
                $count = $crm->recomputeAllAutomatedProbabilities();
                $output = "Recomputed PLS probability for {$count} open CRM leads/opportunities";
            } elseif ($code === 'crm_auto_assign') {
                $res = $crm->assignUnassignedLeads();
                $output = 'Assigned ' . ($res['assigned_count'] ?? 0) . ' unassigned CRM leads across teams';
            }
        } catch (\Throwable $e) {
            $status = 'error';
            $output = $e->getMessage();
        }

        $job->last_run_at = now();
        $job->last_status = $status;
        $job->last_output = $output;
        $job->save();

        AuditLogger::record('job.executed', 'scheduled_job', $job->code, ['status' => $status, 'output' => $output], $request->attributes->get('auth_user'), $request);

        return response()->json($job);
    }
}
