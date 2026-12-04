<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class StrongPassword implements ValidationRule
{
    private const BLOCKED_SUBSTRINGS = [
        'password',
        'passw0rd',
        'qwerty',
        '123456',
        '654321',
        'admin123',
        'letmein',
        'welcome1',
        'changeme',
        'iloveyou',
    ];

    public function __construct(
        private readonly ?string $email = null,
        private readonly ?string $name = null,
    ) {
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (!is_string($value)) {
            $fail('The password must be a valid string.');
            return;
        }

        if ($value !== trim($value)) {
            $fail('The password cannot begin or end with whitespace.');
            return;
        }

        $len = strlen($value);
        if ($len < 12 || $len > 128) {
            $fail('Password must be 12–128 characters long.');
            return;
        }

        if (!preg_match('/[A-Z]/', $value)) {
            $fail('Password must contain at least one uppercase letter (A–Z).');
            return;
        }
        if (!preg_match('/[a-z]/', $value)) {
            $fail('Password must contain at least one lowercase letter (a–z).');
            return;
        }
        if (!preg_match('/[0-9]/', $value)) {
            $fail('Password must contain at least one number (0–9).');
            return;
        }
        if (!preg_match('/[^A-Za-z0-9\s]/', $value)) {
            $fail('Password must contain at least one special symbol (e.g. !@#$%^&*).');
            return;
        }

        $lower = strtolower($value);
        foreach (self::BLOCKED_SUBSTRINGS as $weak) {
            if (str_contains($lower, $weak)) {
                $fail('Password contains a commonly compromised sequence.');
                return;
            }
        }

        if ($this->email) {
            $localPart = strtolower(strtok($this->email, '@') ?: '');
            if (strlen($localPart) >= 4 && str_contains($lower, $localPart)) {
                $fail('Password must not contain your email address.');
                return;
            }
        }

        if ($this->name) {
            foreach (preg_split('/\s+/', strtolower(trim($this->name))) ?: [] as $part) {
                if (strlen($part) >= 4 && str_contains($lower, $part)) {
                    $fail('Password must not contain your name.');
                    return;
                }
            }
        }
    }
}
