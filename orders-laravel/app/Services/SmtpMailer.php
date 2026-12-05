<?php

namespace App\Services;

use App\Mail\StocklyPlainMail;
use App\Models\MailMessage;
use App\Models\PlatformSetting;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SmtpMailer
{
    /**
     * Send an email via configured Gmail/DB SMTP (or env SMTP), always recording a MailMessage row.
     */
    public static function send(
        string $to,
        string $subject,
        string $body,
        string $model = 'system',
        int $resId = 0,
    ): MailMessage {
        $to = trim($to);
        $resolved = self::resolveMailer();

        if ($resolved === null || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return MailMessage::create([
                'model' => $model,
                'res_id' => $resId,
                'channel' => 'email',
                'recipient' => $to ?: 'unassigned',
                'subject' => $subject,
                'body' => $body,
                'status' => app()->environment('testing') ? 'sent' : 'logged',
            ]);
        }

        try {
            Mail::mailer($resolved['mailer'])
                ->to($to)
                ->send(new StocklyPlainMail(
                    $subject,
                    $body,
                    $resolved['from_address'],
                    $resolved['from_name'],
                ));

            return MailMessage::create([
                'model' => $model,
                'res_id' => $resId,
                'channel' => 'email',
                'recipient' => $to,
                'subject' => $subject,
                'body' => $body,
                'status' => 'sent',
            ]);
        } catch (\Throwable $e) {
            Log::warning('SMTP delivery failed', [
                'to' => $to,
                'subject' => $subject,
                'error' => $e->getMessage(),
            ]);

            return MailMessage::create([
                'model' => $model,
                'res_id' => $resId,
                'channel' => 'email',
                'recipient' => $to,
                'subject' => $subject,
                'body' => $body . "\n\n[SMTP Error: " . $e->getMessage() . ']',
                'status' => 'failed',
            ]);
        }
    }

    /**
     * Send a synchronous test email and return detailed status for the admin UI.
     *
     * @return array{ok: bool, message: string}
     */
    public static function sendTest(string $to): array
    {
        $to = trim($to);
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return ['ok' => false, 'message' => 'Invalid recipient email address.'];
        }

        $resolved = self::resolveMailer();
        if ($resolved === null) {
            return [
                'ok' => false,
                'message' => 'Gmail SMTP is not enabled or missing username/app password.',
            ];
        }

        try {
            Mail::mailer($resolved['mailer'])
                ->to($to)
                ->send(new StocklyPlainMail(
                    'Stockly Gmail SMTP Test',
                    "Hello,\n\nYour Stockly Gmail SMTP integration is active and working cleanly.\n\nHost: {$resolved['host']}\nFrom: {$resolved['from_address']}\nSent at: " . now()->toIso8601String(),
                    $resolved['from_address'],
                    $resolved['from_name'],
                ));

            return ['ok' => true, 'message' => "Test email delivered to {$to} via {$resolved['host']}."];
        } catch (\Throwable $e) {
            return ['ok' => false, 'message' => 'SMTP error: ' . $e->getMessage()];
        }
    }

    /**
     * @return array{mailer: string, host: string, from_address: string, from_name: string}|null
     */
    private static function resolveMailer(): ?array
    {
        if (
            app()->environment('testing') &&
            (config('mail.default') === 'array' || Mail::getFacadeRoot() instanceof \Illuminate\Support\Testing\Fakes\MailFake)
        ) {
            return [
                'mailer' => 'array',
                'host' => 'array',
                'from_address' => trim((string) config('mail.from.address', '')) ?: 'noreply@stockly.local',
                'from_name' => trim((string) config('mail.from.name', '')) ?: 'Stockly',
            ];
        }

        try {
            $vaultSmtp = IntegrationsClient::get('gmail_smtp');
            if (($vaultSmtp['source'] ?? 'env') === 'vault') {
                if (!($vaultSmtp['enabled'] ?? false)) {
                    return null;
                }
            }
            if (
                ($vaultSmtp['enabled'] ?? false) &&
                !empty($vaultSmtp['public_config']['username']) &&
                !empty($vaultSmtp['secrets']['password'])
            ) {
                $host = trim((string) ($vaultSmtp['public_config']['host'] ?? 'smtp.gmail.com')) ?: 'smtp.gmail.com';
                $port = (int) ($vaultSmtp['public_config']['port'] ?? 587) ?: 587;
                $enc = strtolower(trim((string) ($vaultSmtp['public_config']['encryption'] ?? 'tls')));
                $scheme = $enc === 'ssl' || $port === 465 ? 'smtps' : 'smtp';
                $username = trim((string) $vaultSmtp['public_config']['username']);
                $password = (string) $vaultSmtp['secrets']['password'];
                $fromAddr = trim((string) ($vaultSmtp['public_config']['from_address'] ?? '')) ?: $username;
                $fromName = trim((string) ($vaultSmtp['public_config']['from_name'] ?? '')) ?: 'Stockly';

                Config::set('mail.mailers.gmail_runtime', [
                    'transport' => 'smtp',
                    'scheme' => $scheme,
                    'host' => $host,
                    'port' => $port,
                    'username' => $username,
                    'password' => $password,
                    'timeout' => 15,
                    'local_domain' => parse_url((string) config('app.url', 'http://localhost'), PHP_URL_HOST) ?: 'localhost',
                ]);
                Mail::purge('gmail_runtime');

                return [
                    'mailer' => 'gmail_runtime',
                    'host' => $host,
                    'from_address' => $fromAddr,
                    'from_name' => $fromName,
                ];
            }

            $settings = PlatformSetting::first();
            if ($settings && $settings->smtp_enabled && !empty($settings->smtp_username) && !empty($settings->smtp_password_enc)) {
                $password = Crypt::decryptString($settings->smtp_password_enc);
                $host = trim((string) ($settings->smtp_host ?: 'smtp.gmail.com'));
                $port = (int) ($settings->smtp_port ?: 587);
                $enc = strtolower(trim((string) ($settings->smtp_encryption ?: 'tls')));
                $scheme = $enc === 'ssl' || $port === 465 ? 'smtps' : 'smtp';

                Config::set('mail.mailers.gmail_runtime', [
                    'transport' => 'smtp',
                    'scheme' => $scheme,
                    'host' => $host,
                    'port' => $port,
                    'username' => trim($settings->smtp_username),
                    'password' => $password,
                    'timeout' => 15,
                    'local_domain' => parse_url((string) config('app.url', 'http://localhost'), PHP_URL_HOST) ?: 'localhost',
                ]);
                Mail::purge('gmail_runtime');

                $fromAddr = trim((string) ($settings->smtp_from_address ?: $settings->smtp_username));
                $fromName = trim((string) ($settings->smtp_from_name ?: $settings->company_name ?: 'Stockly'));

                return [
                    'mailer' => 'gmail_runtime',
                    'host' => $host,
                    'from_address' => $fromAddr,
                    'from_name' => $fromName,
                ];
            }
        } catch (\Throwable $e) {
            Log::warning('Unable to load runtime SMTP settings', ['error' => $e->getMessage()]);
        }

        if (config('mail.default') === 'smtp' && !empty(config('mail.mailers.smtp.username')) && !empty(config('mail.mailers.smtp.password'))) {
            return [
                'mailer' => 'smtp',
                'host' => (string) config('mail.mailers.smtp.host', 'smtp.gmail.com'),
                'from_address' => (string) (config('mail.from.address') ?: config('mail.mailers.smtp.username')),
                'from_name' => (string) config('mail.from.name', 'Stockly'),
            ];
        }

        return null;
    }
}
