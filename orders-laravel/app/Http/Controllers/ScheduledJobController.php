<?php

namespace App\Http\Controllers;

use App\Models\AuthToken;
use App\Models\SaleOrder;
use App\Models\ScheduledJob;
use App\Services\AuditLogger;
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
        ];
        foreach ($defaults as $d) {
            ScheduledJob::firstOrCreate(['code' => $d['code']], $d);
        }

        return response()->json(['data' => ScheduledJob::orderBy('id')->get()]);
    }

    public function run(string $code, Request $request): JsonResponse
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
                $output = 'Generated ' . (int) ($res->json('items_ordered') ?? 0) . ' replenishment lines';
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
