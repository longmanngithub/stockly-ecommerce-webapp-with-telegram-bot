-- Stockly Enterprise CRM Module Migration (Postgres / Supabase — orders schema)

CREATE SCHEMA IF NOT EXISTS orders;

CREATE TABLE IF NOT EXISTS orders.crm_stages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  sequence INTEGER NOT NULL DEFAULT 1,
  is_won BOOLEAN NOT NULL DEFAULT FALSE,
  fold BOOLEAN NOT NULL DEFAULT FALSE,
  rotting_threshold_days INTEGER NOT NULL DEFAULT 0,
  default_probability NUMERIC(5, 2),
  requirements TEXT,
  team_id BIGINT REFERENCES orders.sales_teams(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_stages_sequence_idx ON orders.crm_stages (sequence);
CREATE INDEX IF NOT EXISTS crm_stages_team_id_idx ON orders.crm_stages (team_id);

CREATE TABLE IF NOT EXISTS orders.crm_lost_reasons (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.crm_recurring_plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  number_of_months INTEGER NOT NULL DEFAULT 1,
  sequence INTEGER NOT NULL DEFAULT 10,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'crm_recurring_plans_months_check' AND conrelid = 'orders.crm_recurring_plans'::regclass
  ) THEN
    ALTER TABLE orders.crm_recurring_plans ADD CONSTRAINT crm_recurring_plans_months_check CHECK (number_of_months >= 1);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS orders.crm_tags (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#595959',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.crm_activity_plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders.crm_leads (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'opportunity',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  priority SMALLINT NOT NULL DEFAULT 0,
  won_status TEXT NOT NULL DEFAULT 'pending',

  stage_id BIGINT NOT NULL REFERENCES orders.crm_stages(id),
  user_id BIGINT REFERENCES orders.users(id) ON DELETE SET NULL,
  team_id BIGINT REFERENCES orders.sales_teams(id) ON DELETE SET NULL,
  partner_id BIGINT REFERENCES orders.partners(id) ON DELETE SET NULL,
  lost_reason_id BIGINT REFERENCES orders.crm_lost_reasons(id) ON DELETE SET NULL,
  recurring_plan_id BIGINT REFERENCES orders.crm_recurring_plans(id) ON DELETE SET NULL,

  expected_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  prorated_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  recurring_revenue NUMERIC(14, 2) NOT NULL DEFAULT 0,
  recurring_revenue_monthly NUMERIC(14, 2) NOT NULL DEFAULT 0,
  recurring_revenue_monthly_prorated NUMERIC(14, 2) NOT NULL DEFAULT 0,
  probability NUMERIC(5, 2) NOT NULL DEFAULT 10,
  automated_probability NUMERIC(5, 2) NOT NULL DEFAULT 10,
  is_automated_probability BOOLEAN NOT NULL DEFAULT TRUE,

  contact_name TEXT,
  partner_name TEXT,
  job_position TEXT,
  email_from TEXT,
  phone TEXT,
  website TEXT,
  street TEXT,
  city TEXT,
  zip TEXT,
  country_code TEXT,
  referred TEXT,
  telegram_chat_id TEXT,
  telegram_username TEXT,
  description TEXT,
  lost_feedback TEXT,

  source TEXT NOT NULL DEFAULT 'manual',
  utm_campaign TEXT,
  utm_medium TEXT,
  utm_source TEXT,

  date_deadline DATE,
  date_open TIMESTAMPTZ,
  date_closed TIMESTAMPTZ,
  date_conversion TIMESTAMPTZ,
  date_last_stage_update TIMESTAMPTZ,
  day_open NUMERIC(10, 2) NOT NULL DEFAULT 0,
  day_close NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'crm_leads_probability_check' AND conrelid = 'orders.crm_leads'::regclass
  ) THEN
    ALTER TABLE orders.crm_leads ADD CONSTRAINT crm_leads_probability_check CHECK (probability >= 0 AND probability <= 100);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS crm_leads_email_from_idx ON orders.crm_leads (email_from);
CREATE INDEX IF NOT EXISTS crm_leads_date_deadline_idx ON orders.crm_leads (date_deadline);
CREATE INDEX IF NOT EXISTS crm_leads_stage_id_idx ON orders.crm_leads (stage_id);
CREATE INDEX IF NOT EXISTS crm_leads_user_id_idx ON orders.crm_leads (user_id);
CREATE INDEX IF NOT EXISTS crm_leads_team_id_idx ON orders.crm_leads (team_id);
CREATE INDEX IF NOT EXISTS crm_leads_partner_id_idx ON orders.crm_leads (partner_id);
CREATE INDEX IF NOT EXISTS crm_leads_lost_reason_id_idx ON orders.crm_leads (lost_reason_id);
CREATE INDEX IF NOT EXISTS crm_leads_recurring_plan_id_idx ON orders.crm_leads (recurring_plan_id);
CREATE INDEX IF NOT EXISTS crm_leads_type_active_stage_idx ON orders.crm_leads (type, active, stage_id);
CREATE INDEX IF NOT EXISTS crm_leads_won_deadline_idx ON orders.crm_leads (won_status, date_deadline);
CREATE INDEX IF NOT EXISTS crm_leads_team_user_active_idx ON orders.crm_leads (team_id, user_id, active);

CREATE TABLE IF NOT EXISTS orders.crm_lead_tag (
  lead_id BIGINT NOT NULL REFERENCES orders.crm_leads(id) ON DELETE CASCADE,
  tag_id BIGINT NOT NULL REFERENCES orders.crm_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, tag_id)
);
CREATE INDEX IF NOT EXISTS crm_lead_tag_tag_id_idx ON orders.crm_lead_tag (tag_id);

CREATE TABLE IF NOT EXISTS orders.sales_team_members (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sales_team_id BIGINT NOT NULL REFERENCES orders.sales_teams(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES orders.users(id) ON DELETE CASCADE,
  assignment_max INTEGER NOT NULL DEFAULT 30,
  assignment_optout BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sales_team_id, user_id)
);
CREATE INDEX IF NOT EXISTS sales_team_members_team_idx ON orders.sales_team_members (sales_team_id);
CREATE INDEX IF NOT EXISTS sales_team_members_user_idx ON orders.sales_team_members (user_id);

ALTER TABLE orders.sales_teams ADD COLUMN IF NOT EXISTS use_leads BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders.sales_teams ADD COLUMN IF NOT EXISTS use_opportunities BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders.sales_teams ADD COLUMN IF NOT EXISTS assignment_optout BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE orders.sales_teams ADD COLUMN IF NOT EXISTS alias_email TEXT;
ALTER TABLE orders.sales_teams ADD COLUMN IF NOT EXISTS assignment_rules JSONB;

ALTER TABLE orders.sale_orders ADD COLUMN IF NOT EXISTS opportunity_id BIGINT REFERENCES orders.crm_leads(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS sale_orders_opportunity_id_idx ON orders.sale_orders (opportunity_id);

ALTER TABLE orders.platform_settings ADD COLUMN IF NOT EXISTS crm_use_leads BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders.platform_settings ADD COLUMN IF NOT EXISTS crm_use_recurring_revenues BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders.platform_settings ADD COLUMN IF NOT EXISTS crm_predictive_scoring BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders.platform_settings ADD COLUMN IF NOT EXISTS crm_auto_assign BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
DECLARE
  tbl TEXT;
  pol TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'crm_stages',
      'crm_lost_reasons',
      'crm_recurring_plans',
      'crm_tags',
      'crm_activity_plans',
      'crm_leads',
      'crm_lead_tag',
      'sales_team_members'
    ])
  LOOP
    EXECUTE format('ALTER TABLE orders.%I ENABLE ROW LEVEL SECURITY', tbl);
    pol := tbl || '_service_all';
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'orders' AND tablename = tbl AND policyname = pol
    ) THEN
      EXECUTE format('CREATE POLICY %I ON orders.%I FOR ALL USING (true) WITH CHECK (true)', pol, tbl);
    END IF;
  END LOOP;
END $$;
