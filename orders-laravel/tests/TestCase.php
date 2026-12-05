<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Cache;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        config([
            'services.telegram.token' => '',
            'services.telegram.admin_chat_ids' => [],
            'services.telegram.webhook_secret' => '',
            'services.stripe.secret_key' => '',
            'services.stripe.webhook_secret' => '',
            'services.cutluy.api_key' => '',
            'services.cutluy.webhook_secret' => '',
        ]);
    }
}
