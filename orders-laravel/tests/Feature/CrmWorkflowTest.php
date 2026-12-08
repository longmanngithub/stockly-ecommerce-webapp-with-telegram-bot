<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmLead;
use App\Models\Partner;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CrmWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    private function createTokenForRole(UserRole $role, string $email, ?int $partnerId = null): string
    {
        $user = User::create([
            'name' => ucfirst($role->value) . ' Tester',
            'email' => $email,
            'password' => 'StrongStaff#2026!',
            'role' => $role,
            'partner_id' => $partnerId,
            'is_active' => true,
        ]);
        $user->invalidateRbacCache();

        $res = $this->postJson('/api/auth/login', [
            'email' => $email,
            'password' => 'StrongStaff#2026!',
        ])->assertOk();

        return (string) $res->json('token');
    }

    public function test_crm_rbac_matrix_enforces_read_write_and_manage_boundaries(): void
    {
        $customerPartner = Partner::create([
            'name' => 'Buyer One',
            'email' => 'buyer-rbac@example.com',
            'country_code' => 'US',
            'segment' => 'women',
        ]);
        $customerToken = $this->createTokenForRole(UserRole::Customer, 'buyer-rbac@example.com', $customerPartner->id);
        $viewerToken = $this->createTokenForRole(UserRole::Viewer, 'viewer-rbac@stockly.io');
        $salesmanToken = $this->createTokenForRole(UserRole::Salesman, 'salesman-rbac@stockly.io');
        $managerToken = $this->createTokenForRole(UserRole::SalesManager, 'manager-rbac@stockly.io');

        // Unauthenticated rejected
        $this->getJson('/api/crm/leads')->assertStatus(401);

        // Customer blocked from all CRM endpoints
        $this->getJson('/api/crm/leads', ['Authorization' => "Bearer {$customerToken}"])->assertStatus(403);
        $this->postJson('/api/crm/leads', ['name' => 'Blocked'], ['Authorization' => "Bearer {$customerToken}"])->assertStatus(403);

        // Viewer can read, cannot write or configure
        $this->getJson('/api/crm/leads', ['Authorization' => "Bearer {$viewerToken}"])->assertOk();
        $this->getJson('/api/crm/meta', ['Authorization' => "Bearer {$viewerToken}"])->assertOk();
        $this->postJson('/api/crm/leads', ['name' => 'Viewer Attempt'], ['Authorization' => "Bearer {$viewerToken}"])->assertStatus(403);

        // Salesman can create & update leads, cannot change stage configuration
        $created = $this->postJson('/api/crm/leads', [
            'name' => 'Enterprise Headset Rollout',
            'expected_revenue' => 12000,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();
        $created->assertJsonPath('name', 'Enterprise Headset Rollout');

        $this->postJson('/api/crm/stages', [
            'name' => 'Forbidden Stage',
            'sequence' => 50,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertStatus(403);

        // Sales Manager can configure stages
        $this->postJson('/api/crm/stages', [
            'name' => 'Executive Review',
            'sequence' => 50,
            'default_probability' => 85,
        ], ['Authorization' => "Bearer {$managerToken}"])->assertCreated()
            ->assertJsonPath('name', 'Executive Review');
    }

    public function test_public_lead_capture_sanitizes_handles_honeypot_and_blocks_mass_assignment(): void
    {
        // Honeypot filled -> returns 201 silently without creating a record
        $beforeCount = \App\Models\CrmLead::count();
        $hp = $this->postJson('/api/public/crm/leads', [
            'contact_name' => 'Bot Spam',
            'email_from' => 'bot@spam.example',
            'name' => 'Buy cheap SEO',
            'company_website_hp' => 'https://spam.example',
        ])->assertCreated();
        $hp->assertJsonPath('status', 'received');
        $this->assertSame($beforeCount, \App\Models\CrmLead::count());

        // Valid storefront quote request ignores privileged fields & strips HTML tags
        $res = $this->postJson('/api/public/crm/leads', [
            'contact_name' => '<b>Alice</b> Mercer',
            'partner_name' => 'Mercer Labs',
            'email_from' => 'alice@mercerlabs.io',
            'phone' => '+1-415-555-0133',
            'name' => '<script>alert(1)</script>25x Phone (4a) Pro Quote',
            'description' => 'Need corporate pricing <img src=x onerror=alert(1)> for Q1',
            'expected_revenue' => 14500,
            'country_code' => 'us',
            'utm_source' => 'storefront',
            'utm_medium' => 'quote_modal',
            // Attempted privilege / state injection:
            'type' => 'opportunity',
            'won_status' => 'won',
            'active' => false,
            'probability' => 100,
        ])->assertCreated();

        $reference = (string) $res->json('reference');
        $this->assertStringStartsWith('CRM', $reference);
        $this->assertArrayNotHasKey('id', $res->json());
        $this->assertArrayNotHasKey('user_id', $res->json());

        $lead = \App\Models\CrmLead::where('reference', $reference)->firstOrFail();
        $this->assertSame('lead', $lead->type);
        $this->assertSame('pending', $lead->won_status);
        $this->assertTrue($lead->active);
        $this->assertSame('web', $lead->source);
        $this->assertSame('Alice Mercer', $lead->contact_name);
        $this->assertStringNotContainsString('<script>', $lead->name);
        $this->assertStringNotContainsString('<img', (string) $lead->description);
        $this->assertSame('US', $lead->country_code);
    }

    public function test_lead_conversion_stage_movement_rotting_won_lost_and_restore(): void
    {
        $salesmanToken = $this->createTokenForRole(UserRole::Salesman, 'rep-lifecycle@stockly.io');

        // 1. Create a lead (inbox)
        $leadRes = $this->postJson('/api/crm/leads', [
            'name' => 'Kyoto Flagship Audio Deal',
            'type' => 'lead',
            'contact_name' => 'Ren Takahashi',
            'partner_name' => 'Kyoto Sound Co.',
            'email_from' => 'ren@kyotosound.jp',
            'phone' => '+81-75-555-0199',
            'country_code' => 'JP',
            'expected_revenue' => 15000,
            'priority' => 2,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();

        $leadId = (int) $leadRes->json('id');
        $this->assertSame('lead', $leadRes->json('type'));
        $this->assertNull($leadRes->json('partner_id'));

        // 2. Convert lead -> opportunity with auto-created partner
        $conv = $this->postJson("/api/crm/leads/{$leadId}/convert", [
            'action' => 'convert',
            'partner_action' => 'create',
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertOk();

        $this->assertSame('opportunity', $conv->json('type'));
        $this->assertNotNull($conv->json('partner_id'));
        $this->assertDatabaseHas('partners', ['email' => 'ren@kyotosound.jp']);

        // 3. Move to Proposition stage & verify rotting detection when stage update is aged
        $propStage = \App\Models\CrmStage::where('name', 'Proposition')->firstOrFail();
        $moved = $this->postJson("/api/crm/leads/{$leadId}/stage", [
            'stage_id' => $propStage->id,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertOk();
        $this->assertSame($propStage->id, $moved->json('stage_id'));
        $this->assertFalse($moved->json('is_rotting'));

        \App\Models\CrmLead::where('id', $leadId)->update(['date_last_stage_update' => now()->subDays(20)]);
        $rottingCheck = $this->getJson("/api/crm/leads/{$leadId}", ['Authorization' => "Bearer {$salesmanToken}"])->assertOk();
        $this->assertTrue($rottingCheck->json('is_rotting'));
        $this->getJson('/api/crm/leads?rotting=1', ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk()
            ->assertJsonFragment(['id' => $leadId]);

        // 4. Mark Lost with reason -> inactive + probability 0
        $reason = \App\Models\CrmLostReason::firstOrFail();
        $lost = $this->postJson("/api/crm/leads/{$leadId}/lost", [
            'lost_reason_id' => $reason->id,
            'lost_feedback' => 'Budget frozen until next quarter',
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertOk();
        $this->assertSame('lost', $lost->json('won_status'));
        $this->assertFalse($lost->json('active'));
        $this->assertEquals(0, $lost->json('probability'));
        $this->assertEquals(0, $lost->json('prorated_revenue'));

        // 5. Restore -> active + pending again
        $restored = $this->postJson("/api/crm/leads/{$leadId}/restore", [], [
            'Authorization' => "Bearer {$salesmanToken}",
        ])->assertOk();
        $this->assertSame('pending', $restored->json('won_status'));
        $this->assertTrue($restored->json('active'));

        // 6. Mark Won -> won stage + probability 100
        $won = $this->postJson("/api/crm/leads/{$leadId}/won", [], [
            'Authorization' => "Bearer {$salesmanToken}",
        ])->assertOk();
        $this->assertSame('won', $won->json('won_status'));
        $this->assertTrue($won->json('stage_is_won'));
        $this->assertEquals(100, $won->json('probability'));
        $this->assertEquals(15000, $won->json('prorated_revenue'));
    }

    public function test_duplicate_detection_merge_and_sale_crm_quotation_sync(): void
    {
        Http::fake([
            '*/products/SKU-1' => Http::response(['sku' => 'SKU-1', 'name' => 'Phone (4a) Pro', 'price' => 579.00, 'category_name' => 'Phones', 'standard_price' => 300.00], 200),
            '*/api/v1/products/SKU-1/price*' => Http::response(['unit_price' => 579.00, 'discount_pct' => 0], 200),
            '*/api/v1/stock/reservations/batch' => Http::response(['id' => 42, 'name' => 'WH/OUT/00042'], 200),
            'https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 1]], 200),
            '*' => Http::response(['ok' => true], 200),
        ]);

        $salesmanToken = $this->createTokenForRole(UserRole::Salesman, 'rep-merge@stockly.io');
        $tags = \App\Models\CrmTag::take(2)->pluck('id')->all();

        $leadA = $this->postJson('/api/crm/leads', [
            'name' => 'Merge Primary Deal',
            'type' => 'opportunity',
            'contact_name' => 'Mina Kwon',
            'email_from' => 'mina@busan-retail.kr',
            'expected_revenue' => 200,
            'tag_ids' => [$tags[0]],
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();

        $leadB = $this->postJson('/api/crm/leads', [
            'name' => 'Duplicate Inbound Lead',
            'type' => 'lead',
            'contact_name' => 'Mina Kwon',
            'email_from' => 'mina@busan-retail.kr',
            'expected_revenue' => 950,
            'tag_ids' => [$tags[1]],
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();

        $idA = (int) $leadA->json('id');
        $idB = (int) $leadB->json('id');

        // Duplicate detection finds leadB for leadA
        $dups = $this->getJson("/api/crm/leads/{$idA}/duplicates", ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk();
        $dups->assertJsonFragment(['id' => $idB]);

        // Add activity on leadB before merging
        $this->postJson('/api/activities', [
            'res_model' => 'crm.lead',
            'res_id' => (string) $idB,
            'activity_type' => 'call',
            'summary' => 'Confirm Busan delivery warehouse',
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();

        // Merge leadB into leadA
        $merged = $this->postJson('/api/crm/leads/merge', [
            'lead_ids' => [$idA, $idB],
            'target_id' => $idA,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertOk();

        $this->assertEquals(950, $merged->json('expected_revenue'));
        $this->assertCount(2, $merged->json('tags'));
        $this->assertFalse((bool) \App\Models\CrmLead::findOrFail($idB)->active);
        $this->assertEquals(1, $merged->json('open_activity_count'));

        // Create quotation from opportunity (2 x $579 = $1,158 > $950 -> syncs expected_revenue upward)
        $quote = $this->postJson("/api/crm/leads/{$idA}/quotations", [
            'sku' => 'SKU-1',
            'quantity' => 2,
        ], ['Authorization' => "Bearer {$salesmanToken}"])->assertCreated();

        $this->assertStringStartsWith('SO', (string) $quote->json('order_name'));
        $this->assertEquals(1158.0, (float) $quote->json('opportunity.expected_revenue'));
        $this->assertEquals(1, $quote->json('opportunity.quotation_count'));

        // Order endpoint also shows opportunity_ref & Partner shows leads_count
        $orderName = (string) $quote->json('order_name');
        $this->getJson('/api/orders/' . $orderName, ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk()
            ->assertJsonPath('opportunity_id', $idA);
        $this->getJson('/api/partners?search=mina@busan-retail.kr', ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk()
            ->assertJsonPath('data.0.leads_count', 1);

        // Confirming order + invoicing + paying syncs back into CRM opportunity chatter
        $this->postJson("/api/orders/{$orderName}/confirm", [], ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk();
        $managerToken = $this->createTokenForRole(UserRole::SalesManager, 'mgr-sync@stockly.io');
        $inv = $this->postJson("/api/orders/{$orderName}/invoice", ['invoice_type' => 'regular'], [
            'Authorization' => "Bearer {$managerToken}",
        ])->assertCreated();
        $invId = (int) $inv->json('id');
        $this->postJson("/api/invoices/{$invId}/pay", ['payment_method' => 'card'], [
            'Authorization' => "Bearer {$managerToken}",
        ])->assertOk();

        $leadDetail = $this->getJson("/api/crm/leads/{$idA}", ['Authorization' => "Bearer {$salesmanToken}"])
            ->assertOk();
        $subjects = collect($leadDetail->json('messages'))->pluck('subject')->all();
        $this->assertContains('Quotation Confirmed', $subjects);
        $this->assertContains('Invoice Created', $subjects);
        $this->assertContains('Invoice Paid', $subjects);
    }

    public function test_recurring_mrr_pls_scoring_activity_plan_and_team_auto_assign(): void
    {
        $managerToken = $this->createTokenForRole(UserRole::SalesManager, 'mgr-pls@stockly.io');
        $repUser = User::where('email', 'mgr-pls@stockly.io')->firstOrFail();

        $yearlyPlan = \App\Models\CrmRecurringPlan::where('name', 'Yearly')->firstOrFail();
        $team = \App\Models\SalesTeam::firstOrFail();

        // Configure team member quota & rules
        $this->patchJson("/api/crm/teams/{$team->id}", [
            'assignment_optout' => false,
            'members' => [
                ['user_id' => $repUser->id, 'assignment_max' => 25, 'assignment_optout' => false],
            ],
        ], ['Authorization' => "Bearer {$managerToken}"])->assertOk();

        // Create unassigned opportunity with Yearly recurring plan ($12,000 / 12 months = $1,000 MRR)
        $created = $this->postJson('/api/crm/leads', [
            'name' => 'Annual Fleet Subscription',
            'type' => 'opportunity',
            'team_id' => $team->id,
            'user_id' => null,
            'expected_revenue' => 20000,
            'recurring_revenue' => 12000,
            'recurring_plan_id' => $yearlyPlan->id,
            'probability' => 50,
            'country_code' => 'US',
            'email_from' => 'fleet@enterprise.us',
        ], ['Authorization' => "Bearer {$managerToken}"])->assertCreated();

        $leadId = (int) $created->json('id');
        $this->assertEquals(1000.0, (float) $created->json('recurring_revenue_monthly'));
        $this->assertEquals(500.0, (float) $created->json('recurring_revenue_monthly_prorated'));
        $this->assertFalse($created->json('is_automated_probability'));

        // Revert to automated PLS probability
        $reverted = $this->postJson("/api/crm/leads/{$leadId}/recompute-probability", [], [
            'Authorization' => "Bearer {$managerToken}",
        ])->assertOk();
        $this->assertTrue($reverted->json('is_automated_probability'));
        $this->assertGreaterThan(0, (float) $reverted->json('probability'));

        // Launch Activity Plan
        $plan = \App\Models\CrmActivityPlan::firstOrFail();
        $planRes = $this->postJson("/api/crm/leads/{$leadId}/activity-plan", [
            'plan_id' => $plan->id,
        ], ['Authorization' => "Bearer {$managerToken}"])->assertCreated();
        $this->assertGreaterThanOrEqual(2, (int) $planRes->json('created'));

        // Run Team Rule-Based Auto-Assign -> assigns user_id
        $assign = $this->postJson("/api/crm/teams/{$team->id}/assign-leads", [], [
            'Authorization' => "Bearer {$managerToken}",
        ])->assertOk();
        $this->assertGreaterThanOrEqual(1, (int) $assign->json('assigned_count'));
        $this->assertSame($repUser->id, \App\Models\CrmLead::findOrFail($leadId)->user_id);

        // Analytics + Settings + Security checks (internal secret required for source=telegram)
        $this->getJson('/api/crm/analytics', ['Authorization' => "Bearer {$managerToken}"])
            ->assertOk()
            ->assertJsonStructure(['kpis', 'stage_funnel', 'lost_reasons', 'by_team', 'by_source', 'forecast_months']);

        config()->set('services.internal_secret', 'test-internal-secret');
        $spoofed = $this->postJson('/api/public/crm/leads', [
            'contact_name' => 'Spoofer',
            'email_from' => 'spoof@example.com',
            'name' => 'Attempted Telegram Source',
            'source' => 'telegram',
        ])->assertCreated();
        $this->assertSame('web', \App\Models\CrmLead::where('reference', $spoofed->json('reference'))->value('source'));

        $trustedBot = $this->postJson('/api/public/crm/leads', [
            'contact_name' => 'Telegram Buyer',
            'name' => 'Telegram Inquiry: 10x Ear (3a)',
            'source' => 'telegram',
            'telegram_chat_id' => '777888999',
            'telegram_username' => 'tg_buyer',
        ], ['X-Internal-Secret' => 'test-internal-secret'])->assertCreated();
        $this->assertSame('telegram', \App\Models\CrmLead::where('reference', $trustedBot->json('reference'))->value('source'));
    }

    public function test_crm_security_hardening_url_scheme_wildcard_escape_and_cross_module_rbac(): void
    {
        $crmOnlyRole = \App\Models\Role::create([
            'slug' => 'crm_only_custom',
            'name' => 'CRM Only Custom',
            'color' => '#333333',
            'is_system' => false,
        ]);
        $permIds = \App\Models\Permission::whereIn('key', ['crm.read', 'crm.write'])->pluck('id')->all();
        $crmOnlyRole->permissions()->sync($permIds);

        $crmUser = User::create([
            'name' => 'CRM Only Rep',
            'email' => 'crmonly@stockly.io',
            'password' => 'StrongStaff#2026!',
            'role' => UserRole::Viewer,
            'custom_role_id' => $crmOnlyRole->id,
            'is_active' => true,
        ]);
        $crmUser->roles()->sync([$crmOnlyRole->id]);
        $crmUser->invalidateRbacCache();

        $crmToken = (string) $this->postJson('/api/auth/login', [
            'email' => 'crmonly@stockly.io',
            'password' => 'StrongStaff#2026!',
        ])->assertOk()->json('token');

        // Rejects javascript: URI scheme
        $badSite = $this->postJson('/api/crm/leads', [
            'name' => 'Unsafe Website Check',
            'website' => 'javascript:alert(1)',
        ], ['Authorization' => "Bearer {$crmToken}"])->assertCreated();
        $this->assertNull($badSite->json('website'));

        $leadId = (int) $badSite->json('id');

        // Missing orders.write blocks quotation creation even when user holds crm.write
        $this->postJson("/api/crm/leads/{$leadId}/quotations", [
            'sku' => 'SKU-1',
            'quantity' => 1,
        ], ['Authorization' => "Bearer {$crmToken}"])->assertStatus(403);

        // Missing orders.write blocks creating sale.order activities
        $this->postJson('/api/activities', [
            'res_model' => 'sale.order',
            'res_id' => '1',
            'activity_type' => 'todo',
            'summary' => 'Cross-model attempt',
        ], ['Authorization' => "Bearer {$crmToken}"])->assertStatus(403);

        // Allowed on crm.lead
        $this->postJson('/api/activities', [
            'res_model' => 'crm.lead',
            'res_id' => (string) $leadId,
            'activity_type' => 'call',
            'summary' => 'Legit CRM call',
        ], ['Authorization' => "Bearer {$crmToken}"])->assertCreated();

        // LIKE wildcard '%' does not return unrelated leads
        $wildcardRes = $this->getJson('/api/crm/leads?search=' . urlencode('%'), [
            'Authorization' => "Bearer {$crmToken}",
        ])->assertOk();
        $this->assertSame(0, count($wildcardRes->json('data') ?? []));

        // Relation & batch serialization return open activities cleanly with string res_id keys
        $leadModel = CrmLead::with('activities')->findOrFail($leadId);
        $this->assertSame(1, $leadModel->activities->count());
        $this->assertSame(1, $leadModel->activities()->where('state', 'open')->count());

        $listRes = $this->getJson('/api/crm/leads?per_page=all', [
            'Authorization' => "Bearer {$crmToken}",
        ])->assertOk();
        $row = collect($listRes->json('data'))->firstWhere('id', $leadId);
        $this->assertNotNull($row);
        $this->assertSame(1, $row['open_activity_count']);
        $this->assertSame('Legit CRM call', $row['next_activity_summary']);
    }
}

