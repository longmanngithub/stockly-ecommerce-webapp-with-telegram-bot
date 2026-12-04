<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'inventory' => [
        'url' => env('INVENTORY_URL', 'http://inventory:8080'),
    ],

    'reports' => [
        'url' => env('REPORTS_URL', 'http://reports:8001'),
    ],

    'telegram' => [
        'token' => env('TELEGRAM_BOT_TOKEN', ''),
        'bot_username' => env('TELEGRAM_BOT_USERNAME', env('NEXT_PUBLIC_TELEGRAM_BOT_USERNAME', '')),
        'admin_chat_ids' => array_values(array_filter(array_map('trim', explode(',', (string) env('TELEGRAM_ADMIN_CHAT_IDS', ''))))),
    ],

    'opa' => [
        'url' => env('OPA_URL', ''),
    ],

    'integrations' => [
        'url' => env('INTEGRATIONS_URL', ''),
    ],

    'stripe' => [
        'publishable_key' => env('STRIPE_PUBLISHABLE_KEY', env('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', '')),
        'secret_key' => env('STRIPE_SECRET_KEY', ''),
        'webhook_secret' => env('STRIPE_WEBHOOK_SECRET', ''),
    ],

    'cutluy' => [
        'base_url' => env('CUTLUY_BASE_URL', 'https://cutluy.com'),
        'api_key' => env('CUTLUY_API_KEY', ''),
        'webhook_secret' => env('CUTLUY_WEBHOOK_SECRET', ''),
    ],

    'internal_secret' => env('INTERNAL_SERVICE_SECRET', ''),

];
