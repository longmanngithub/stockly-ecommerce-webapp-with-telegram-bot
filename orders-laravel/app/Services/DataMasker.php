<?php

namespace App\Services;

use App\Models\Partner;

final class DataMasker
{
    public static function maskEmail(?string $email): ?string
    {
        if ($email === null) {
            return null;
        }
        $trimmed = trim($email);
        if ($trimmed === '') {
            return null;
        }
        if (!str_contains($trimmed, '@')) {
            return self::maskAddress($trimmed);
        }

        [$local, $domain] = explode('@', $trimmed, 2);
        $len = mb_strlen($local);
        if ($len <= 1) {
            $maskedLocal = '*';
        } elseif ($len === 2) {
            $maskedLocal = mb_substr($local, 0, 1) . '*';
        } else {
            $maskedLocal = mb_substr($local, 0, 2) . '***';
        }

        return "{$maskedLocal}@{$domain}";
    }

    public static function maskPhone(?string $phone): ?string
    {
        if ($phone === null) {
            return null;
        }
        $trimmed = trim($phone);
        if ($trimmed === '') {
            return null;
        }

        $digitsOnly = preg_replace('/\D+/', '', $trimmed) ?? '';
        $keepDigits = strlen($digitsOnly) >= 5 ? 4 : (strlen($digitsOnly) >= 3 ? 2 : 0);

        if ($keepDigits === 0) {
            return str_repeat('*', max(4, mb_strlen($trimmed)));
        }

        $totalDigits = strlen($digitsOnly);
        $maskUntilDigit = $totalDigits - $keepDigits;
        $digitIndex = 0;
        $out = '';
        $chars = preg_split('//u', $trimmed, -1, PREG_SPLIT_NO_EMPTY) ?: [];

        foreach ($chars as $ch) {
            if (ctype_digit($ch)) {
                $out .= $digitIndex < $maskUntilDigit ? '*' : $ch;
                $digitIndex++;
            } elseif (preg_match('/[A-Za-z]/', $ch)) {
                $out .= '*';
            } else {
                $out .= $ch;
            }
        }

        if ($out === $trimmed) {
            return '***' . substr($digitsOnly, -$keepDigits);
        }

        return $out;
    }

    public static function maskVat(?string $vat): ?string
    {
        if ($vat === null) {
            return null;
        }
        $trimmed = trim($vat);
        if ($trimmed === '') {
            return null;
        }
        $len = mb_strlen($trimmed);
        if ($len <= 4) {
            return str_repeat('*', max(4, $len));
        }

        return mb_substr($trimmed, 0, 2) . str_repeat('*', $len - 4) . mb_substr($trimmed, -2);
    }

    public static function maskAddress(?string $street): ?string
    {
        if ($street === null) {
            return null;
        }
        $trimmed = trim($street);
        if ($trimmed === '') {
            return null;
        }
        $len = mb_strlen($trimmed);
        if ($len <= 4) {
            return '••••';
        }

        return mb_substr($trimmed, 0, 2) . '•••••' . mb_substr($trimmed, -2);
    }

    public static function maskZip(?string $zip): ?string
    {
        if ($zip === null) {
            return null;
        }
        $trimmed = trim($zip);
        if ($trimmed === '') {
            return null;
        }
        if (mb_strlen($trimmed) <= 2) {
            return '***';
        }

        return mb_substr($trimmed, 0, 2) . '***';
    }

    public static function maskIdentifier(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }
        if (mb_strlen($trimmed) <= 4) {
            return '••••';
        }

        return '••••' . mb_substr($trimmed, -4);
    }

    public static function isMaskedValue(mixed $value): bool
    {
        if (!is_string($value)) {
            return false;
        }

        return str_contains($value, '***') || str_contains($value, '•••');
    }

    public static function maskPartner(?Partner $partner, bool $unmasked = false): ?array
    {
        if (!$partner) {
            return null;
        }

        $arr = $partner->toArray();
        if ($unmasked) {
            $arr['pii_masked'] = false;
            return $arr;
        }

        $arr['email'] = self::maskEmail($partner->email);
        $arr['phone'] = self::maskPhone($partner->phone);
        $arr['street'] = self::maskAddress($partner->street);
        $arr['zip'] = self::maskZip($partner->zip);
        $arr['vat'] = self::maskVat($partner->vat);
        $arr['telegram_chat_id'] = self::maskIdentifier($partner->telegram_chat_id);
        $arr['pii_masked'] = true;

        return $arr;
    }

    public static function maskSecretInText(string $text): string
    {
        if ($text === '') {
            return '';
        }

        $redacted = preg_replace('/bot\d+:[A-Za-z0-9_-]{20,}/', 'bot[REDACTED]', $text) ?? $text;
        $redacted = preg_replace('/\b(sk|pk|rk)_(test|live)_[A-Za-z0-9]+\b/', '$1_$2_[REDACTED]', $redacted) ?? $redacted;
        $redacted = preg_replace('/\bwhsec_[A-Za-z0-9]+\b/', 'whsec_[REDACTED]', $redacted) ?? $redacted;
        $redacted = preg_replace('/Bearer\s+[A-Za-z0-9._\-+=]+/i', 'Bearer [REDACTED]', $redacted) ?? $redacted;
        $redacted = preg_replace('/(api[_-]?key|token|secret|password)\s*[:=]\s*[^\s&,"\']+/i', '$1=[REDACTED]', $redacted) ?? $redacted;

        return $redacted;
    }
}
