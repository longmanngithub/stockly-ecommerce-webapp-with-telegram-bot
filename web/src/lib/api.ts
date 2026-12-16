export type UserRoleName =
  | "super_admin"
  | "admin"
  | "sales_manager"
  | "salesman"
  | "inventory_manager"
  | "inventory_user"
  | "purchasing_manager"
  | "viewer"
  | "customer";

export interface RoleSummary {
  id: number;
  slug: string;
  name: string;
  color: string;
  is_system: boolean;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRoleName;
  is_staff?: boolean;
  roles?: RoleSummary[];
  permissions?: string[];
  partner_id?: number | null;
  avatar_url?: string | null;
  telegram_linked?: boolean;
  telegram_username?: string | null;
  is_active?: boolean;
  onboarding_completed?: boolean;
}

export function isStaffUser(user?: Partial<AuthUser> | null): boolean {
  if (!user) return false;
  if (user.is_staff === true) return true;
  if (user.role && user.role !== "customer") return true;
  return Boolean(user.roles?.some((r) => r.slug && r.slug !== "customer"));
}

export interface CartItemDTO {
  sku: string;
  name: string;
  price: number;
  maxQty: number;
  categoryName: string;
  imageUrl?: string | null;
  quantity: number;
}

export interface RedisStats {
  connected: boolean;
  driver: string;
  cache_store: string;
  queue_driver: string;
  version: string;
  uptime_seconds: number;
  connected_clients: number;
  used_memory_human: string;
  keyspace_hits: number;
  keyspace_misses: number;
  hit_rate_pct: number;
  rbac_epoch: number;
  ttl_policies: Array<{ key_pattern: string; ttl_seconds: number; purpose: string }>;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
  has_more?: boolean;
}

export interface Product {
  id: number;
  sku: string;
  barcode?: string;
  name: string;
  description?: string;
  type: "consu" | "service" | "combo";
  is_storable: boolean;
  category_id: number;
  category_name: string;
  price: number;
  list_price: number;
  old_price: number;
  standard_price: number;
  sale_discount_pct: number;
  stock: number;
  qty_available: number;
  reserved_qty: number;
  free_qty: number;
  incoming_qty: number;
  outgoing_qty: number;
  virtual_available: number;
  min_qty: number;
  is_low_stock: boolean;
  image_tag?: string;
  image_url?: string;
  tags?: string[];
  attributes?: Record<string, string>;
  weight?: number;
  tracking?: "none" | "lot" | "serial";
}

export interface Category {
  id: number;
  name: string;
  complete_name: string;
}

export interface Pricelist {
  id: number;
  name: string;
  currency: string;
  active?: boolean;
  items?: Array<{
    id: number;
    applied_on: string;
    category_id?: number;
    product_id?: number;
    sku?: string;
    min_quantity: number;
    compute_price: string;
    price_discount: number;
    fixed_price: number;
  }>;
}

export interface PriceEval {
  sku: string;
  quantity: number;
  pricelist_id: number;
  pricelist_name: string;
  base_price: number;
  unit_price: number;
  discount_pct: number;
  applied_on?: string;
  rule_applied?: string;
}

export interface Quant {
  id: number;
  product_id: number;
  sku: string;
  product_name: string;
  location_id: number;
  location_name: string;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  updated_at: string;
}

export interface Picking {
  id: number;
  name: string;
  origin: string;
  picking_type: string;
  location_id: number;
  location_name?: string;
  location_dest_id: number;
  location_dest_name?: string;
  partner_name?: string;
  priority?: string;
  note?: string;
  backorder_id?: number | null;
  batch_id?: number | null;
  state: string;
  scheduled_date: string;
  date_done?: string;
  moves: Array<{
    id: number;
    sku: string;
    product_name: string;
    product_uom_qty: number;
    reserved_qty: number;
    done_qty: number;
    location_id?: number;
    location_name?: string;
    location_dest_id?: number;
    location_dest_name?: string;
    lot_name?: string;
    package_name?: string;
    uom_name?: string;
    state: string;
  }>;
}

export interface StockMoveRow {
  id: number;
  picking_id: number;
  product_id: number;
  sku: string;
  product_name?: string;
  product_uom_qty: number;
  reserved_qty: number;
  done_qty: number;
  location_id: number;
  location_name?: string;
  location_dest_id: number;
  location_dest_name?: string;
  lot_name?: string;
  package_name?: string;
  uom_name?: string;
  origin: string;
  state: string;
  created_at: string;
}

export interface Orderpoint {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  product_min_qty: number;
  product_max_qty: number;
  qty_on_hand: number;
  qty_forecast: number;
  qty_to_order: number;
  is_low_stock: boolean;
}

export interface SaleOrder {
  id: number;
  name: string;
  partner_id: number;
  partner_name: string;
  country_code: string;
  sales_team_id?: number | null;
  sales_team_name?: string | null;
  opportunity_id?: number | null;
  opportunity_ref?: string | null;
  state: string;
  locked: boolean;
  delivery_status: string;
  invoicing_policy?: string;
  invoice_status?: string;
  payment_state?: string;
  payment_terms?: string;
  payment_term_id?: number | null;
  fiscal_position_id?: number | null;
  validity_date?: string | null;
  amount_untaxed: number;
  amount_tax: number;
  amount_total: number;
  margin_total?: number;
  picking_ref?: string;
  source: string;
  utm_campaign?: string | null;
  utm_medium?: string | null;
  utm_source?: string | null;
  signed_by?: string | null;
  signed_at?: string | null;
  optional_lines?: Array<{ sku: string; product_name?: string; quantity: number; price_unit: number }>;
  template_id?: number | null;
  note?: string | null;
  date_order?: string;
  created_at?: string;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    category_name: string;
    product_uom_qty: number;
    uom_name?: string;
    qty_delivered: number;
    qty_invoiced?: number;
    price_unit: number;
    purchase_cost?: number;
    margin?: number;
    old_price: number;
    discount: number;
    tax_rate?: number;
    price_subtotal: number;
    price_total: number;
  }>;
  messages?: Array<{
    id: number;
    channel: string;
    recipient: string | null;
    subject: string;
    body: string;
    status: string;
    created_at: string;
  }>;
}

export interface Partner {
  id: number;
  name: string;
  email: string | null;
  phone?: string | null;
  country_code: string;
  city: string | null;
  street?: string | null;
  zip?: string | null;
  segment: string;
  partner_type?: "customer" | "vendor" | "both";
  vat?: string | null;
  payment_term_id?: number | null;
  pricelist_id?: number | null;
  credit_limit?: number;
  tags?: string[] | null;
  notes?: string | null;
  avatar_url?: string | null;
  is_company?: boolean;
  telegram_chat_id: string | null;
  telegram_username: string | null;
  orders_count?: number;
  invoices_count?: number;
  leads_count?: number;
  active?: boolean;
  pii_masked?: boolean;
}

export interface SummaryReport {
  period: string;
  total_orders: number;
  prev_orders: number;
  orders_delta_pct: number;
  total_customers: number;
  prev_customers: number;
  customers_delta_pct: number;
  total_revenue: number;
  prev_revenue: number;
  revenue_delta_pct: number;
  cancelled_orders: number;
  source_split: {
    web_pct: number;
    telegram_pct: number;
    web_count: number;
    telegram_count: number;
  };
  heatmap_7d: Array<{ date: string; label: string; revenue: number; orders: number }>;
  sparkline: Array<{ date: string; revenue: number; orders: number }>;
  last_sync?: { synced_orders: number; finished_at: string | null } | null;
}

export interface MonthlyOrderPoint {
  month: string;
  month_iso: string;
  sold: number;
  returned: number;
  revenue: number;
}

export interface CategoryShare {
  category: string;
  units: number;
  revenue: number;
  share_pct: number;
}

export interface CountryShare {
  country: string;
  orders: number;
  revenue: number;
  share_pct: number;
}

export interface ProductSaleRow {
  sku: string;
  name: string;
  category: string;
  items_sold: number;
  revenue: number;
  new_price: number;
  old_price: number;
  sale_pct: number;
}

export interface DailySaleRow {
  day: string | null;
  sku: string;
  product_name: string;
  units: number;
  revenue: number;
}

export interface NotificationItem {
  id: number;
  res_id: number | null;
  channel: string;
  recipient: string | null;
  subject: string;
  body: string;
  status: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_email: string | null;
  actor_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  ip_address: string | null;
  request_id: string | null;
  created_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  code: string;
  email: string;
  phone: string;
  country_code: string;
  city: string;
  lead_time_days: number;
  active: boolean;
  notes?: string;
  sku_count?: number;
}

export interface ProductSupplierInfo {
  id: number;
  sku: string;
  product_name?: string;
  supplier_id: number;
  supplier_name: string;
  vendor_code: string;
  min_qty: number;
  price: number;
  currency: string;
  delay_days: number;
  sequence: number;
}

export interface PurchaseOrder {
  id: number;
  name: string;
  supplier_id: number;
  supplier_name: string;
  warehouse_id: number;
  warehouse_code: string;
  origin?: string;
  state: string;
  receipt_status?: string;
  invoice_status?: string;
  payment_terms?: string;
  vendor_ref?: string;
  incoterm?: string;
  agreement_id?: number | null;
  approval_required?: boolean;
  amount_total: number;
  currency: string;
  expected_date: string;
  receipt_picking_id?: number | null;
  receipt_ref?: string;
  notes?: string;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    quantity: number;
    received_qty: number;
    price_unit: number;
    subtotal: number;
  }>;
  created_at: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
  reception_steps?: string;
  delivery_steps?: string;
  address?: string;
}

export interface StockLocation {
  id: number;
  name: string;
  complete_name: string;
  usage: string;
  warehouse_id?: number | null;
  parent_id?: number | null;
  removal_strategy?: string;
  max_capacity?: number;
  active?: boolean;
}

export interface UnitOfMeasure {
  id: number;
  name: string;
  category: string;
  uom_type: string;
  ratio: number;
  active: boolean;
}

export interface ProductAttribute {
  id: number;
  name: string;
  create_mode: string;
  values: Array<{ id: number; attribute_id: number; name: string; html_color?: string }>;
}

export interface PutawayRule {
  id: number;
  location_in_id: number;
  location_in_name: string;
  sku?: string;
  category_id?: number | null;
  category_name?: string;
  location_out_id: number;
  location_out_name: string;
  active: boolean;
}

export interface StockRoute {
  id: number;
  name: string;
  active: boolean;
  rules: Array<{
    id: number;
    name: string;
    action: string;
    location_src_id: number;
    location_src_name: string;
    location_dest_id: number;
    location_dest_name: string;
    sequence: number;
  }>;
}

export interface StockPackageType {
  id: number;
  name: string;
  max_weight: number;
  width: number;
  length: number;
  height: number;
}

export interface StockPackage {
  id: number;
  name: string;
  package_type_id?: number | null;
  type_name?: string;
  location_id: number;
  location_name: string;
  weight: number;
  contents: Array<{ sku: string; product_name: string; quantity: number }>;
  created_at: string;
}

export interface PickingBatch {
  id: number;
  name: string;
  state: string;
  user_name?: string;
  picking_ids: number[];
  pickings?: Picking[];
  created_at: string;
}

export interface ValuationLayer {
  id: number;
  product_id: number;
  sku: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  value: number;
  method: string;
  reference: string;
  created_at: string;
}

export interface LandedCost {
  id: number;
  name: string;
  picking_id: number;
  picking_ref: string;
  split_method: string;
  total_cost: number;
  lines: Array<{ name: string; amount: number }>;
  state: string;
  created_at: string;
}

export interface StockForecast {
  sku: string;
  product_name: string;
  on_hand: number;
  incoming: number;
  outgoing: number;
  forecasted: number;
  entries?: Array<{
    document_type: string;
    reference: string;
    direction: string;
    quantity: number;
    scheduled_at: string;
    running_qty: number;
  }>;
}

export interface PurchaseAgreement {
  id: number;
  name: string;
  agreement_type: "blanket" | "tender";
  supplier_id: number;
  supplier_name: string;
  state: string;
  start_date: string;
  end_date: string;
  notes?: string;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    quantity: number;
    ordered_qty: number;
    price_unit: number;
  }>;
  po_ids?: number[];
  created_at: string;
}

export interface SalesTeamMemberDef {
  id?: number;
  sales_team_id?: number;
  user_id: number;
  assignment_max: number;
  assignment_optout: boolean;
  active?: boolean;
  user?: { id: number; name: string; email: string };
}

export interface SalesTeam {
  id: number;
  name: string;
  leader_id?: number | null;
  leader?: { id: number; name: string } | null;
  invoiced_target: number;
  active: boolean;
  use_leads?: boolean;
  use_opportunities?: boolean;
  assignment_optout?: boolean;
  alias_email?: string | null;
  assignment_rules?: Record<string, unknown> | null;
  members?: SalesTeamMemberDef[];
}

export interface CrmStage {
  id: number;
  name: string;
  sequence: number;
  is_won: boolean;
  fold: boolean;
  rotting_threshold_days: number;
  default_probability?: number | null;
  requirements?: string | null;
  team_id?: number | null;
  leads_count?: number;
}

export interface CrmLostReason {
  id: number;
  name: string;
  active: boolean;
}

export interface CrmRecurringPlan {
  id: number;
  name: string;
  number_of_months: number;
  sequence: number;
  active: boolean;
}

export interface CrmTag {
  id: number;
  name: string;
  color: string;
}

export interface CrmActivityPlan {
  id: number;
  name: string;
  active: boolean;
  steps: Array<{ activity_type: "call" | "email" | "meeting" | "todo"; summary: string; delay_days: number }>;
}

export interface CrmLead {
  id: number;
  reference: string;
  name: string;
  type: "lead" | "opportunity";
  active: boolean;
  priority: number;
  won_status: "pending" | "won" | "lost";
  stage_id: number;
  stage_name: string;
  stage_is_won: boolean;
  user_id?: number | null;
  salesperson_name?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  partner_id?: number | null;
  partner_name_resolved?: string | null;
  lost_reason_id?: number | null;
  lost_reason_name?: string | null;
  lost_feedback?: string | null;
  recurring_plan_id?: number | null;
  recurring_plan_name?: string | null;
  expected_revenue: number;
  prorated_revenue: number;
  recurring_revenue: number;
  recurring_revenue_monthly: number;
  recurring_revenue_monthly_prorated: number;
  probability: number;
  automated_probability: number;
  is_automated_probability: boolean;
  contact_name?: string | null;
  partner_name?: string | null;
  job_position?: string | null;
  email_from?: string | null;
  email_state?: "correct" | "incorrect" | "missing";
  phone?: string | null;
  phone_state?: "correct" | "incorrect" | "missing";
  website?: string | null;
  street?: string | null;
  city?: string | null;
  zip?: string | null;
  country_code?: string | null;
  referred?: string | null;
  telegram_chat_id?: string | null;
  telegram_username?: string | null;
  description?: string | null;
  source: string;
  utm_campaign?: string | null;
  utm_medium?: string | null;
  utm_source?: string | null;
  date_deadline?: string | null;
  date_open?: string | null;
  date_closed?: string | null;
  date_conversion?: string | null;
  date_last_stage_update?: string | null;
  day_open: number;
  day_close: number;
  days_in_stage: number;
  is_rotting: boolean;
  tags: CrmTag[];
  quotation_count: number;
  sale_order_count: number;
  sale_amount_total: number;
  open_activity_count: number;
  next_activity_date?: string | null;
  next_activity_summary?: string | null;
  next_activity_state: "overdue" | "today" | "planned" | "none";
  created_at?: string | null;
  updated_at?: string | null;
  duplicate_count?: number;
  duplicates?: Array<{
    id: number;
    reference: string;
    name: string;
    type: "lead" | "opportunity";
    stage_name: string;
    email_from?: string | null;
    phone?: string | null;
    expected_revenue: number;
    won_status: "pending" | "won" | "lost";
  }>;
  orders?: Array<{
    id: number;
    name: string;
    state: string;
    amount_total: number;
    payment_state?: string;
    date_order?: string | null;
  }>;
  messages?: Array<{
    id: number;
    channel: string;
    recipient: string | null;
    subject: string;
    body: string;
    created_at: string;
  }>;
}

export interface CrmSettingsFlags {
  crm_use_leads: boolean;
  crm_use_recurring_revenues: boolean;
  crm_predictive_scoring: boolean;
  crm_auto_assign: boolean;
}

export interface CrmMeta {
  stages: CrmStage[];
  lost_reasons: CrmLostReason[];
  recurring_plans: CrmRecurringPlan[];
  tags: CrmTag[];
  activity_plans: CrmActivityPlan[];
  teams: SalesTeam[];
  salespeople: Array<{ id: number; name: string; email: string; role: string }>;
  settings: CrmSettingsFlags;
}

export interface CrmAnalytics {
  kpis: {
    total_leads_inbox: number;
    open_opportunities: number;
    expected_pipeline: number;
    prorated_pipeline: number;
    expected_mrr: number;
    won_count: number;
    won_revenue: number;
    lost_count: number;
    win_rate: number;
    avg_days_to_assign: number;
    avg_days_to_close: number;
    rotting_count: number;
  };
  stage_funnel: Array<{
    stage_id: number;
    name: string;
    is_won: boolean;
    count: number;
    expected_revenue: number;
    prorated_revenue: number;
  }>;
  lost_reasons: Array<{ reason: string; count: number; expected_revenue: number }>;
  by_team: Array<{
    team: string;
    open_count: number;
    won_count: number;
    pipeline_revenue: number;
    won_revenue: number;
    invoiced_target: number;
  }>;
  by_source: Array<{ source: string; total: number; won: number; expected_revenue: number }>;
  forecast_months: Array<{
    month: string;
    label: string;
    count: number;
    expected_revenue: number;
    prorated_revenue: number;
  }>;
}

export interface TaxDef {
  id: number;
  name: string;
  type_tax_use: "sale" | "purchase" | "none";
  amount_type: "percent" | "fixed";
  amount: number;
  active: boolean;
}

export interface PaymentTerm {
  id: number;
  name: string;
  days: number;
  note?: string | null;
  active: boolean;
}

export interface JournalDef {
  id: number;
  name: string;
  code: string;
  type: "sale" | "purchase" | "bank" | "cash" | "general";
  currency: string;
  active: boolean;
}

export interface CurrencyDef {
  id: number;
  code: string;
  name: string;
  symbol: string;
  rate: number;
  active: boolean;
}

export interface FiscalPosition {
  id: number;
  name: string;
  country_code?: string | null;
  tax_rate_override?: number | null;
  auto_apply: boolean;
  active: boolean;
}

export interface PaymentItem {
  id: number;
  name: string;
  invoice_id?: number | null;
  partner_id: number;
  partner?: Partner;
  journal?: JournalDef;
  payment_type: "inbound" | "outbound";
  payment_method: string;
  amount: number;
  currency: string;
  payment_date: string;
  memo?: string | null;
  state: string;
}

export interface StockLot {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  quantity: number;
  expiration_date?: string | null;
  note?: string;
  created_at: string;
}

export interface StockScrap {
  id: number;
  name: string;
  sku: string;
  product_name: string;
  quantity: number;
  reason: string;
  state: string;
  created_at: string;
}

export interface ManagedUser {
  id: number;
  name: string;
  email: string;
  role: UserRoleName;
  roles?: RoleSummary[];
  custom_role_id?: number | null;
  custom_role_name?: string | null;
  avatar_url?: string | null;
  telegram_chat_id?: string | null;
  telegram_username?: string | null;
  is_active: boolean;
  last_login_at?: string | null;
  permissions: string[];
  overrides: Array<{ key: string; effect: "grant" | "revoke" }>;
  created_at: string;
}

export interface PermissionDef {
  id: number;
  key: string;
  group: string;
  parent?: string | null;
  label: string;
  description?: string;
}

export interface RoleMember {
  id: number;
  name: string;
  email: string;
  avatar_url?: string | null;
  is_active?: boolean;
}

export interface RoleDef {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
  color: string;
  is_system: boolean;
  permissions: string[];
  members_count?: number;
  members?: RoleMember[];
}

export interface StaffInvitationItem {
  id: number;
  email: string;
  name: string;
  primary_role: string;
  roles: RoleSummary[];
  invited_by?: string | null;
  status: "pending" | "accepted" | "expired";
  accepted_at?: string | null;
  expires_at: string;
  created_at?: string | null;
}

export interface PaymentCheckoutResponse {
  payment_id: string;
  status: string;
  amount: number;
  currency: string;
  checkout_url?: string | null;
  qr_string?: string | null;
  order_name: string;
}

export interface StripeIntentResponse {
  payment_id: string;
  client_secret: string;
  publishable_key: string;
  status: string;
  order_name: string;
  amount: number;
  currency: string;
}

export interface IntegrationFieldSpec {
  key: string;
  label: string;
  env_key: string;
  placeholder: string;
  default_value?: string;
  required: boolean;
  is_secret: boolean;
  input_type: string;
  options?: string[];
  help_text?: string;
}

export interface MaskedSecretFieldView {
  key: string;
  label: string;
  env_key: string;
  placeholder: string;
  required: boolean;
  masked_value: string;
  has_value: boolean;
  source: "vault" | "env" | "unset";
}

export interface IntegrationProviderItem {
  provider: string;
  name: string;
  category: string;
  description: string;
  enabled: boolean;
  status: "active" | "standby" | "error" | "unconfigured";
  source: "vault" | "env" | "unset";
  public_fields: IntegrationFieldSpec[];
  public_config: Record<string, string>;
  secret_fields: MaskedSecretFieldView[];
  last_tested_at?: string | null;
  last_test_ok?: boolean | null;
  last_test_message?: string;
  updated_by?: string;
  updated_at?: string | null;
}

export interface ActiveCredentialRow {
  env_key: string;
  provider: string;
  provider_name: string;
  field_key: string;
  label: string;
  is_secret: boolean;
  masked_value: string;
  has_value: boolean;
  source: "vault" | "env" | "unset";
}

export interface PaymentStatusResponse {
  order_name: string;
  order_state: string;
  payment_state: string;
  provider: string | null;
  payment_id?: string | null;
  status: string;
  checkout_url?: string | null;
  qr_string?: string | null;
  amount?: number;
  currency?: string;
  paid_at?: string | null;
  paid: boolean;
}

export interface PlatformSettings {
  id: number;
  company_name: string;
  company_logo_url?: string | null;
  currency: string;
  default_tax_rate: number;
  country_code: string;
  timezone: string;
  default_warehouse_code: string;
  auto_replenish_enabled: boolean;
  s3_enabled: boolean;
  telegram_bot_username?: string | null;
  onboarding_completed_at?: string | null;
  smtp_enabled?: boolean;
  smtp_host?: string;
  smtp_port?: number;
  smtp_encryption?: string;
  smtp_username?: string | null;
  smtp_has_password?: boolean;
  smtp_from_address?: string | null;
  smtp_from_name?: string | null;
}

export interface Invoice {
  id: number;
  name: string;
  move_type?: "out_invoice" | "out_refund" | "in_invoice" | "in_refund";
  sale_order_id?: number | null;
  order_name?: string | null;
  purchase_order_id?: number | null;
  purchase_order_ref?: string | null;
  partner_id?: number;
  partner_name: string;
  journal_id?: number | null;
  journal_name?: string | null;
  state: "draft" | "posted" | "paid" | "cancel";
  payment_state?: "not_paid" | "partial" | "paid" | "reversed";
  currency?: string;
  amount_untaxed?: number;
  amount_tax?: number;
  amount_total: number;
  amount_paid: number;
  amount_residual?: number;
  payment_method?: string | null;
  three_way_match?: "matched" | "partial" | "exception" | "na";
  reversed_entry_id?: number | null;
  notes?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  created_at?: string | null;
}

export interface QuotationTemplate {
  id: number;
  name: string;
  note?: string | null;
  validity_days: number;
  lines: Array<{
    id: number;
    sku: string;
    product_name: string;
    quantity: number;
    price_unit: number;
  }>;
}

export interface ActivityItem {
  id: number;
  res_model: string;
  res_id: string;
  activity_type: "call" | "email" | "meeting" | "todo";
  summary: string;
  note?: string | null;
  due_date?: string | null;
  assigned_to_name?: string | null;
  state: "open" | "done";
}

export interface ScheduledJobItem {
  id: number;
  code: string;
  name: string;
  interval_minutes: number;
  active: boolean;
  last_run_at?: string | null;
  last_status: string;
  last_output?: string | null;
}

export interface SessionInfo {
  id: number;
  name: string;
  current: boolean;
  last_used_at?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
}

export type ReportSummary = SummaryReport;

export interface SystemStatusResponse {
  overall: "healthy" | "degraded";
  services: Array<{
    key: string;
    label: string;
    healthy: boolean;
    status: number;
    latency_ms: number;
  }>;
}

export function parseApiError(err: unknown, fallback = "Request failed"): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function buildQuery(params?: Record<string, string | number | boolean | undefined>): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

const inflightReads = new Map<string, Promise<unknown>>();
const microReadCache = new Map<string, { exp: number; data: unknown }>();

export function clearApiReadCache(): void {
  microReadCache.clear();
  inflightReads.clear();
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || "GET").toUpperCase();
  if (method !== "GET") {
    clearApiReadCache();
  }

  const ctrl = new AbortController();
  const timer = typeof setTimeout !== "undefined" ? setTimeout(() => ctrl.abort(), 25_000) : null;
  const externalSignal = init?.signal;
  const onExternalAbort = () => ctrl.abort();
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Request timed out. Please try again.");
    }
    throw new Error("Network error. Check your connection and retry.");
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const errObj = data.error as { message?: string } | string | undefined;
    const msg =
      (typeof data.message === "string" && data.message) ||
      (typeof errObj === "object" && errObj?.message) ||
      (typeof errObj === "string" && errObj) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

function peekCachedRead<T>(key: string): T | null {
  const hit = microReadCache.get(key);
  if (hit && hit.exp > Date.now()) {
    return hit.data as T;
  }
  return null;
}

function primeAuthMe<T extends { user: AuthUser }>(res: T): T {
  microReadCache.set("auth:me", { exp: Date.now() + 20_000, data: { user: res.user } });
  return res;
}

function cachedRead<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  opts?: { force?: boolean }
): Promise<T> {
  const force = Boolean(opts?.force);
  if (force) {
    microReadCache.delete(key);
  } else {
    const now = Date.now();
    const hit = microReadCache.get(key);
    if (hit && hit.exp > now) {
      return Promise.resolve(hit.data as T);
    }
    const active = inflightReads.get(key);
    if (active) {
      return active as Promise<T>;
    }
  }
  const promise = loader()
    .then((data) => {
      microReadCache.set(key, { exp: Date.now() + ttlMs, data });
      return data;
    })
    .finally(() => {
      if (inflightReads.get(key) === promise) {
        inflightReads.delete(key);
      }
    });
  inflightReads.set(key, promise);
  return promise;
}

export const api = {
  // Auth BFF & System Health
  peekMe: () => peekCachedRead<{ user: AuthUser }>("auth:me"),
  peekSystemStatus: () => peekCachedRead<SystemStatusResponse>("sys:status"),
  login: (body: { email: string; password: string }) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }).then(primeAuthMe),
  register: (body: {
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    country_code?: string;
  }) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }).then(primeAuthMe),
  logout: () =>
    apiFetch<{ logged_out?: boolean }>("/api/auth/logout", { method: "POST" }).finally(
      clearApiReadCache
    ),
  me: () => cachedRead("auth:me", 20_000, () => apiFetch<{ user: AuthUser }>("/api/auth/me")),
  telegramWidgetLogin: (payload: Record<string, unknown>) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/telegram", {
      method: "POST",
      body: JSON.stringify(payload),
    }).then(primeAuthMe),
  telegramWebAppLogin: (init_data: string) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/telegram-webapp", {
      method: "POST",
      body: JSON.stringify({ init_data }),
    }).then(primeAuthMe),
  verifyTelegramCode: (code: string) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/telegram-code", {
      method: "POST",
      body: JSON.stringify({ code }),
    }).then(primeAuthMe),
  createTelegramLoginRequest: () =>
    apiFetch<{
      token: string;
      status: string;
      bot_username?: string | null;
      deep_link?: string | null;
      expires_at: string;
    }>("/api/auth/telegram-login", { method: "POST" }),
  pollTelegramLoginRequest: (token: string) =>
    apiFetch<{ status: "pending" | "approved" | "denied" | "expired"; expires_at?: string }>(
      `/api/auth/telegram-login/${encodeURIComponent(token)}`
    ),
  exchangeTelegramLoginRequest: (token: string) =>
    apiFetch<{ user: AuthUser; expires_at: string }>(
      `/api/auth/telegram-login/${encodeURIComponent(token)}`,
      { method: "POST" }
    ).then(primeAuthMe),
  verifyStaffInvitation: (token: string) =>
    apiFetch<{
      valid: boolean;
      email: string;
      name: string;
      inviter_name?: string | null;
      roles: RoleSummary[];
      expires_at: string;
    }>(`/api/auth/invitations?token=${encodeURIComponent(token)}`),
  acceptStaffInvitation: (body: {
    token: string;
    name?: string;
    password: string;
    password_confirmation: string;
  }) =>
    apiFetch<{ user: AuthUser; expires_at: string }>("/api/auth/invitations", {
      method: "POST",
      body: JSON.stringify(body),
    }).then(primeAuthMe),
  requestPasswordReset: (email: string) =>
    apiFetch<{ message?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifyResetToken: (token: string) =>
    apiFetch<{ valid: boolean; email_hint?: string }>(
      `/api/auth/forgot-password?token=${encodeURIComponent(token)}`
    ),
  resetPassword: (body: {
    token: string;
    password: string;
    password_confirmation: string;
    email?: string;
  }) =>
    apiFetch<{ reset?: boolean; message?: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  systemStatus: (opts?: { force?: boolean }) =>
    cachedRead(
      "sys:status",
      30_000,
      () => apiFetch<SystemStatusResponse>("/api/system/status"),
      opts
    ),

  // Inventory Engine
  listProducts: (params?: {
    page?: number;
    per_page?: number;
    category_id?: string;
    search?: string;
    low_stock?: boolean;
    sort?: "sku" | "name" | "price" | "stock";
  }) =>
    apiFetch<{ data: Product[]; meta?: PaginationMeta }>(
      `/api/proxy/inventory/api/v1/products${buildQuery(params)}`
    ),
  createProduct: (body: {
    sku: string;
    name: string;
    category_id: number;
    list_price: number;
    old_price?: number;
    initial_stock?: number;
    image_url?: string;
    tags?: string[];
    weight?: number;
    tracking?: string;
  }) =>
    apiFetch<Product>("/api/proxy/inventory/api/v1/products", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProduct: (
    sku: string,
    body: {
      name?: string;
      category_id?: number;
      list_price?: number;
      old_price?: number;
      image_url?: string;
      tags?: string[];
      weight?: number;
      tracking?: string;
    }
  ) =>
    apiFetch<Product>(`/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listCategories: () =>
    cachedRead("inv:categories", 30_000, () =>
      apiFetch<{ data: Category[] }>("/api/proxy/inventory/api/v1/categories")
    ),
  createCategory: (body: { name: string; parent_id?: number | null }) =>
    apiFetch<Category>("/api/proxy/inventory/api/v1/categories", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listPricelists: () =>
    cachedRead("inv:pricelists", 30_000, () =>
      apiFetch<{ data: Pricelist[] }>("/api/proxy/inventory/api/v1/pricelists")
    ),
  evaluatePrice: (sku: string, qty: number, pricelistId: number) =>
    apiFetch<PriceEval>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/price?qty=${qty}&pricelist_id=${pricelistId}`
    ),
  listQuants: () => apiFetch<{ data: Quant[] }>("/api/proxy/inventory/api/v1/stock/quants"),
  listPickings: () => apiFetch<{ data: Picking[] }>("/api/proxy/inventory/api/v1/stock/pickings"),
  validatePicking: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/validate`, {
      method: "POST",
    }),
  adjustStock: (body: { sku: string; location_id?: number; new_quantity: number; reason: string }) =>
    apiFetch<Quant>("/api/proxy/inventory/api/v1/stock/adjustments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listOrderpoints: (lowStockOnly?: boolean) =>
    apiFetch<{ data: Orderpoint[] }>(
      `/api/proxy/inventory/api/v1/stock/orderpoints${lowStockOnly ? "?low_stock=true" : ""}`
    ),
  updateOrderpoint: (sku: string, body: { product_min_qty: number; product_max_qty: number }) =>
    apiFetch<Orderpoint>(
      `/api/proxy/inventory/api/v1/stock/orderpoints/${encodeURIComponent(sku)}`,
      { method: "PUT", body: JSON.stringify(body) }
    ),

  // Order Service
  listOrders: (params?: {
    page?: number;
    per_page?: number;
    status?: string;
    source?: string;
    search?: string;
  }) =>
    apiFetch<{ data: SaleOrder[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/orders${buildQuery(params)}`
    ),
  getOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}`),
  createOrder: (body: {
    partner_id?: number;
    customer_name?: string;
    customer_email?: string;
    pricelist_id?: number;
    template_id?: number;
    sales_team_id?: number;
    payment_term_id?: number;
    fiscal_position_id?: number;
    invoicing_policy?: "ordered" | "delivered";
    validity_date?: string;
    utm_campaign?: string;
    utm_medium?: string;
    utm_source?: string;
    optional_lines?: Array<{ sku: string; product_name?: string; quantity: number; price_unit: number }>;
    lines: Array<{ sku: string; quantity: number; discount?: number; tax_id?: number; uom_name?: string }>;
    auto_confirm?: boolean;
    payment_state?: "unpaid" | "pending" | "paid";
    source?: "web" | "telegram" | "api";
    note?: string;
  }, idempotencyKey?: string) =>
    apiFetch<SaleOrder>("/api/proxy/orders/api/orders", {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      body: JSON.stringify(body),
    }),
  confirmOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/confirm`, {
      method: "POST",
    }),
  deliverOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/deliver`, {
      method: "POST",
    }),
  cancelOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/cancel`, {
      method: "POST",
    }),
  listPartners: (params?: { partner_type?: string; search?: string }) =>
    apiFetch<{ data: Partner[] }>(`/api/proxy/orders/api/partners${buildQuery(params)}`),
  getPartner: (id: number, unmask = false) =>
    apiFetch<Partner>(`/api/proxy/orders/api/partners/${id}${unmask ? "?unmask=1" : ""}`),
  listNotifications: () =>
    apiFetch<{ data: NotificationItem[] }>("/api/proxy/orders/api/notifications"),
  listAuditLogs: (params?: { page?: number; per_page?: number; action?: string }) =>
    apiFetch<{ data: AuditLogEntry[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/audit-logs${buildQuery(params)}`
    ),

  // Analytics Engine
  summary: (period: string) =>
    apiFetch<SummaryReport>(
      `/api/proxy/reports/api/reports/summary?period=${encodeURIComponent(period)}`
    ),
  monthlyOrders: () =>
    apiFetch<{ data: MonthlyOrderPoint[] }>("/api/proxy/reports/api/reports/monthly-orders"),
  topCategories: (period: string) =>
    apiFetch<{ data: CategoryShare[] }>(
      `/api/proxy/reports/api/reports/top-categories?period=${encodeURIComponent(period)}`
    ),
  salesByCountry: (period: string) =>
    apiFetch<{ data: CountryShare[] }>(
      `/api/proxy/reports/api/reports/sales-by-country?period=${encodeURIComponent(period)}`
    ),
  productSales: () =>
    apiFetch<{ data: ProductSaleRow[] }>("/api/proxy/reports/api/reports/product-sales"),
  dailySales: (params?: { from?: string; to?: string; sku?: string }) =>
    apiFetch<DailySaleRow[]>(`/api/proxy/reports/api/reports/daily-sales${buildQuery(params)}`),
  syncReports: () =>
    apiFetch<{ synced_orders?: number; status?: string }>("/api/proxy/reports/api/reports/sync", {
      method: "POST",
    }),
  exportCsvUrl: () => "/api/proxy/reports/api/reports/export.csv",

  // Telegram Bot Gateway
  botHealth: () => apiFetch<Record<string, unknown>>("/api/proxy/bot/health"),
  simulateBot: (body: { command: string; role: "customer" | "admin" }) =>
    apiFetch<{ text?: string; plainText?: string; reply?: string; role?: string; command?: string }>(
      "/api/proxy/bot/simulate",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),

  // Multi-Warehouse, Returns, Lots, Scrap & Full ERP Inventory
  listWarehouses: () =>
    cachedRead("inv:warehouses", 15_000, () =>
      apiFetch<{ data: Warehouse[] }>("/api/proxy/inventory/api/v1/warehouses")
    ),
  createWarehouse: (body: { code: string; name: string; reception_steps?: string; delivery_steps?: string; address?: string }) =>
    apiFetch<Warehouse>("/api/proxy/inventory/api/v1/warehouses", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listLocations: () =>
    cachedRead("inv:locations", 15_000, () =>
      apiFetch<{ data: StockLocation[] }>("/api/proxy/inventory/api/v1/locations")
    ),
  createLocation: (body: { name: string; usage?: string; warehouse_id?: number | null; removal_strategy?: string; max_capacity?: number }) =>
    apiFetch<StockLocation>("/api/proxy/inventory/api/v1/locations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createPicking: (body: {
    origin: string;
    picking_type: "incoming" | "outgoing" | "internal";
    location_id?: number;
    location_dest_id?: number;
    partner_name?: string;
    scheduled_date?: string;
    priority?: "normal" | "urgent";
    note?: string;
    lines: Array<{ sku: string; qty: number; lot_id?: number; package_id?: number; uom_id?: number }>;
  }) =>
    apiFetch<Picking>("/api/proxy/inventory/api/v1/stock/pickings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  validatePickingWithInput: (id: number, body?: { line_done_qty?: Record<number, number>; create_backorder?: boolean }) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/validate`, {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
  checkPickingAvailability: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/check-availability`, { method: "POST" }),
  cancelPicking: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/cancel`, { method: "POST" }),
  listMoves: (params?: { sku?: string; location_id?: number; state?: string }) =>
    apiFetch<{ data: StockMoveRow[] }>(`/api/proxy/inventory/api/v1/stock/moves${buildQuery(params)}`),
  returnPicking: (id: number) =>
    apiFetch<Picking>(`/api/proxy/inventory/api/v1/stock/pickings/${id}/return`, { method: "POST" }),
  listLots: (sku?: string) =>
    apiFetch<{ data: StockLot[] }>(`/api/proxy/inventory/api/v1/stock/lots${buildQuery({ sku })}`),
  createLot: (body: { sku: string; name?: string; quantity: number; expiration_date?: string; note?: string }) =>
    apiFetch<StockLot>("/api/proxy/inventory/api/v1/stock/lots", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listScraps: () => apiFetch<{ data: StockScrap[] }>("/api/proxy/inventory/api/v1/stock/scraps"),
  createScrap: (body: { sku: string; quantity: number; reason: string }) =>
    apiFetch<StockScrap>("/api/proxy/inventory/api/v1/stock/scraps", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listPutawayRules: () => apiFetch<{ data: PutawayRule[] }>("/api/proxy/inventory/api/v1/stock/putaway-rules"),
  createPutawayRule: (body: { location_in_id: number; location_out_id: number; sku?: string; category_id?: number }) =>
    apiFetch<PutawayRule>("/api/proxy/inventory/api/v1/stock/putaway-rules", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deletePutawayRule: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/inventory/api/v1/stock/putaway-rules/${id}`, { method: "DELETE" }),
  listRoutes: () => apiFetch<{ data: StockRoute[] }>("/api/proxy/inventory/api/v1/stock/routes"),
  createRoute: (body: { name: string; rules: Array<{ name: string; action: string; location_src_id: number; location_dest_id: number }> }) =>
    apiFetch<StockRoute>("/api/proxy/inventory/api/v1/stock/routes", { method: "POST", body: JSON.stringify(body) }),
  listPackageTypes: () => apiFetch<{ data: StockPackageType[] }>("/api/proxy/inventory/api/v1/stock/package-types"),
  listPackages: () => apiFetch<{ data: StockPackage[] }>("/api/proxy/inventory/api/v1/stock/packages"),
  createPackage: (body: { name?: string; package_type_id?: number; location_id?: number; sku?: string; quantity?: number; weight?: number }) =>
    apiFetch<StockPackage>("/api/proxy/inventory/api/v1/stock/packages", { method: "POST", body: JSON.stringify(body) }),
  movePackage: (id: number, locationDestID: number) =>
    apiFetch<StockPackage>(`/api/proxy/inventory/api/v1/stock/packages/${id}/move`, {
      method: "POST",
      body: JSON.stringify({ location_dest_id: locationDestID }),
    }),
  listBatches: () => apiFetch<{ data: PickingBatch[] }>("/api/proxy/inventory/api/v1/stock/batches"),
  createBatch: (body: { name?: string; user_name?: string; picking_ids: number[] }) =>
    apiFetch<PickingBatch>("/api/proxy/inventory/api/v1/stock/batches", { method: "POST", body: JSON.stringify(body) }),
  validateBatch: (id: number) =>
    apiFetch<PickingBatch>(`/api/proxy/inventory/api/v1/stock/batches/${id}/validate`, { method: "POST" }),
  listValuationLayers: (sku?: string) =>
    apiFetch<{ data: ValuationLayer[] }>(`/api/proxy/inventory/api/v1/stock/valuation${buildQuery({ sku })}`),
  listLandedCosts: () => apiFetch<{ data: LandedCost[] }>("/api/proxy/inventory/api/v1/stock/landed-costs"),
  createLandedCost: (body: { picking_id: number; split_method: string; lines: Array<{ name: string; amount: number }> }) =>
    apiFetch<LandedCost>("/api/proxy/inventory/api/v1/stock/landed-costs", { method: "POST", body: JSON.stringify(body) }),
  getStockForecast: (sku: string) =>
    apiFetch<StockForecast>(`/api/proxy/inventory/api/v1/stock/forecast${buildQuery({ sku })}`),

  // UoM, Attributes, Variants & Pricelist Rules
  listUoMs: () =>
    cachedRead("inv:uoms", 30_000, () =>
      apiFetch<{ data: UnitOfMeasure[] }>("/api/proxy/inventory/api/v1/uoms")
    ),
  createUoM: (body: { name: string; category: string; uom_type: string; ratio: number }) =>
    apiFetch<UnitOfMeasure>("/api/proxy/inventory/api/v1/uoms", { method: "POST", body: JSON.stringify(body) }),
  listAttributes: () =>
    cachedRead("inv:attributes", 30_000, () =>
      apiFetch<{ data: ProductAttribute[] }>("/api/proxy/inventory/api/v1/attributes")
    ),
  createAttribute: (body: { name: string; create_mode?: string; values: string[] }) =>
    apiFetch<ProductAttribute>("/api/proxy/inventory/api/v1/attributes", { method: "POST", body: JSON.stringify(body) }),
  createProductVariant: (parentSku: string, body: { sku: string; name?: string; attributes: Record<string, string>; list_price?: number; initial_stock?: number; image_url?: string }) =>
    apiFetch<Product>(`/api/proxy/inventory/api/v1/products/${encodeURIComponent(parentSku)}/variants`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createPricelist: (body: { name: string; currency?: string }) =>
    apiFetch<Pricelist>("/api/proxy/inventory/api/v1/pricelists", { method: "POST", body: JSON.stringify(body) }),
  addPricelistItem: (pricelistId: number, body: { applied_on: string; sku?: string; category_id?: number; min_quantity: number; compute_price: string; fixed_price?: number; price_discount?: number }) =>
    apiFetch<Record<string, unknown>>(`/api/proxy/inventory/api/v1/pricelists/${pricelistId}/items`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listVendorPricelists: () =>
    apiFetch<{ data: ProductSupplierInfo[] }>("/api/proxy/inventory/api/v1/vendor-pricelists"),

  // Suppliers, Vendor Pricelists, Purchase Orders & Replenishment
  listSuppliers: (search?: string) =>
    apiFetch<{ data: Supplier[] }>(`/api/proxy/inventory/api/v1/suppliers${buildQuery({ search })}`),
  createSupplier: (body: {
    name: string;
    code?: string;
    email?: string;
    phone?: string;
    country_code?: string;
    city?: string;
    lead_time_days?: number;
    notes?: string;
  }) =>
    apiFetch<Supplier>("/api/proxy/inventory/api/v1/suppliers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSupplier: (id: number, body: Partial<Supplier>) =>
    apiFetch<Supplier>(`/api/proxy/inventory/api/v1/suppliers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listProductSuppliers: (sku: string) =>
    apiFetch<{ data: ProductSupplierInfo[] }>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers`
    ),
  upsertProductSupplier: (
    sku: string,
    body: { supplier_id: number; vendor_code?: string; min_qty: number; price: number; delay_days?: number }
  ) =>
    apiFetch<ProductSupplierInfo>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers`,
      { method: "POST", body: JSON.stringify(body) }
    ),
  deleteProductSupplier: (sku: string, id: number) =>
    apiFetch<{ deleted: boolean }>(
      `/api/proxy/inventory/api/v1/products/${encodeURIComponent(sku)}/suppliers/${id}`,
      { method: "DELETE" }
    ),
  listPurchaseOrders: (status?: string) =>
    apiFetch<{ data: PurchaseOrder[] }>(
      `/api/proxy/inventory/api/v1/purchase-orders${buildQuery({ status })}`
    ),
  createPurchaseOrder: (body: {
    supplier_id: number;
    warehouse_id?: number;
    origin?: string;
    payment_terms?: string;
    vendor_ref?: string;
    incoterm?: string;
    approval_required?: boolean;
    notes?: string;
    auto_confirm?: boolean;
    lines: Array<{ sku: string; quantity: number; price_unit?: number }>;
  }) =>
    apiFetch<PurchaseOrder>("/api/proxy/inventory/api/v1/purchase-orders", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendPurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/send`, { method: "POST" }),
  approvePurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/approve`, { method: "POST" }),
  confirmPurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/confirm`, {
      method: "POST",
    }),
  receivePurchaseOrder: (id: number, lineQtys?: Record<number, number>) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/receive`, {
      method: "POST",
      body: JSON.stringify(lineQtys ? { line_qtys: lineQtys } : {}),
    }),
  lockPurchaseOrder: (id: number, lock: boolean) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/${lock ? "lock" : "unlock"}`, { method: "POST" }),
  cancelPurchaseOrder: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-orders/${id}/cancel`, {
      method: "POST",
    }),
  listPurchaseAgreements: () =>
    apiFetch<{ data: PurchaseAgreement[] }>("/api/proxy/inventory/api/v1/purchase-agreements"),
  createPurchaseAgreement: (body: {
    agreement_type: "blanket" | "tender";
    supplier_id: number;
    start_date?: string;
    end_date?: string;
    notes?: string;
    lines: Array<{ sku: string; quantity: number; price_unit: number }>;
  }) =>
    apiFetch<PurchaseAgreement>("/api/proxy/inventory/api/v1/purchase-agreements", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createRFQFromAgreement: (id: number) =>
    apiFetch<PurchaseOrder>(`/api/proxy/inventory/api/v1/purchase-agreements/${id}/create-rfq`, { method: "POST" }),
  selectTenderWinner: (agreementId: number, poId: number) =>
    apiFetch<PurchaseAgreement>(`/api/proxy/inventory/api/v1/purchase-agreements/${agreementId}/select-winner/${poId}`, { method: "POST" }),
  runAutoReplenishment: () =>
    apiFetch<{ purchase_orders: PurchaseOrder[]; items_ordered: number }>(
      "/api/proxy/inventory/api/v1/replenishment/run",
      { method: "POST" }
    ),
  replenishProduct: (sku: string, body?: { quantity?: number; supplier_id?: number; auto_confirm?: boolean }) =>
    apiFetch<PurchaseOrder>(
      `/api/proxy/inventory/api/v1/stock/orderpoints/${encodeURIComponent(sku)}/replenish`,
      { method: "POST", body: JSON.stringify(body || {}) }
    ),

  // Quotations, Templates, Invoices, Bills, Payments, Contacts & Accounting Deps
  sendQuotation: (name: string) =>
    apiFetch<
      SaleOrder & {
        delivery?: {
          email_status: string;
          email_recipient: string | null;
          telegram_status: string;
          telegram_chat_id: string | null;
        };
      }
    >(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/send-quotation`, {
      method: "POST",
    }),
  acceptOrder: (name: string, signedBy: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/accept`, {
      method: "POST",
      body: JSON.stringify({ signed_by: signedBy }),
    }),
  duplicateOrder: (name: string) =>
    apiFetch<SaleOrder>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/duplicate`, { method: "POST" }),
  addOrderNote: (name: string, body: { body: string; channel?: "note" | "email" }) =>
    apiFetch<NotificationItem>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listInvoices: (params?: { page?: number; per_page?: number; move_type?: string; state?: string; payment_state?: string; search?: string }) =>
    apiFetch<{ data: Invoice[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/invoices${buildQuery(params)}`
    ),
  createInvoiceFromOrder: (name: string, body?: { invoice_type?: "regular" | "down_payment_percent" | "down_payment_fixed"; down_payment_value?: number }) =>
    apiFetch<Invoice>(`/api/proxy/orders/api/orders/${encodeURIComponent(name)}/invoice`, {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
  createBill: (body: {
    partner_id?: number;
    supplier_name?: string;
    purchase_order_id?: number;
    purchase_order_ref?: string;
    amount_untaxed: number;
    amount_tax?: number;
    ordered_qty?: number;
    received_qty?: number;
    billed_qty?: number;
    due_date?: string;
    notes?: string;
  }) =>
    apiFetch<Invoice>("/api/proxy/orders/api/bills", { method: "POST", body: JSON.stringify(body) }),
  createCreditNote: (id: number) =>
    apiFetch<Invoice>(`/api/proxy/orders/api/invoices/${id}/credit-note`, { method: "POST" }),
  postInvoice: (id: number) =>
    apiFetch<Invoice>(`/api/proxy/orders/api/invoices/${id}/post`, { method: "POST" }),
  sendInvoice: (id: number) =>
    apiFetch<{ sent: boolean; status: string; recipient: string }>(`/api/proxy/orders/api/invoices/${id}/send`, {
      method: "POST",
    }),
  payInvoice: (id: number, paymentMethod = "card") =>
    apiFetch<Invoice>(`/api/proxy/orders/api/invoices/${id}/pay`, {
      method: "POST",
      body: JSON.stringify({ payment_method: paymentMethod }),
    }),
  listPayments: () => apiFetch<{ data: PaymentItem[] }>("/api/proxy/orders/api/payments"),
  registerPayment: (invoiceId: number, body: { amount: number; journal_id?: number; payment_method?: string; payment_date?: string; memo?: string }) =>
    apiFetch<{ payment: PaymentItem; invoice: Invoice }>(`/api/proxy/orders/api/invoices/${invoiceId}/payments`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listSalesTeams: () =>
    cachedRead("ord:teams", 15_000, () =>
      apiFetch<{ data: SalesTeam[] }>("/api/proxy/orders/api/sales-teams")
    ),
  createSalesTeam: (body: { name: string; invoiced_target?: number }) =>
    apiFetch<SalesTeam>("/api/proxy/orders/api/sales-teams", { method: "POST", body: JSON.stringify(body) }),
  listTaxes: () =>
    cachedRead("ord:taxes", 15_000, () => apiFetch<{ data: TaxDef[] }>("/api/proxy/orders/api/taxes")),
  createTax: (body: { name: string; type_tax_use: string; amount: number }) =>
    apiFetch<TaxDef>("/api/proxy/orders/api/taxes", { method: "POST", body: JSON.stringify(body) }),
  listPaymentTerms: () =>
    cachedRead("ord:terms", 15_000, () =>
      apiFetch<{ data: PaymentTerm[] }>("/api/proxy/orders/api/payment-terms")
    ),
  createPaymentTerm: (body: { name: string; days: number; note?: string }) =>
    apiFetch<PaymentTerm>("/api/proxy/orders/api/payment-terms", { method: "POST", body: JSON.stringify(body) }),
  listJournals: () => apiFetch<{ data: JournalDef[] }>("/api/proxy/orders/api/journals"),
  createJournal: (body: { name: string; code: string; type: string; currency?: string }) =>
    apiFetch<JournalDef>("/api/proxy/orders/api/journals", { method: "POST", body: JSON.stringify(body) }),
  listCurrencies: () => apiFetch<{ data: CurrencyDef[] }>("/api/proxy/orders/api/currencies"),
  createCurrency: (body: { code: string; name: string; symbol?: string; rate: number }) =>
    apiFetch<CurrencyDef>("/api/proxy/orders/api/currencies", { method: "POST", body: JSON.stringify(body) }),
  listFiscalPositions: () =>
    cachedRead("ord:fiscal-positions", 15_000, () =>
      apiFetch<{ data: FiscalPosition[] }>("/api/proxy/orders/api/fiscal-positions")
    ),
  createFiscalPosition: (body: { name: string; country_code?: string; tax_rate_override?: number }) =>
    apiFetch<FiscalPosition>("/api/proxy/orders/api/fiscal-positions", { method: "POST", body: JSON.stringify(body) }),
  createPartner: (body: Partial<Partner> & { name: string }) =>
    apiFetch<Partner>("/api/proxy/orders/api/partners", { method: "POST", body: JSON.stringify(body) }),
  updatePartner: (id: number, body: Partial<Partner>) =>
    apiFetch<Partner>(`/api/proxy/orders/api/partners/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archivePartner: (id: number) =>
    apiFetch<{ archived: boolean }>(`/api/proxy/orders/api/partners/${id}`, { method: "DELETE" }),
  listQuotationTemplates: () =>
    cachedRead("ord:templates", 15_000, () =>
      apiFetch<{ data: QuotationTemplate[] }>("/api/proxy/orders/api/quotation-templates")
    ),
  createQuotationTemplate: (body: {
    name: string;
    note?: string;
    validity_days?: number;
    lines: Array<{ sku: string; product_name?: string; quantity: number; price_unit?: number }>;
  }) =>
    apiFetch<QuotationTemplate>("/api/proxy/orders/api/quotation-templates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteQuotationTemplate: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/quotation-templates/${id}`, {
      method: "DELETE",
    }),
  listActivities: (resModel?: string, resId?: string, extra?: { state?: "open" | "done"; mine?: boolean }) =>
    apiFetch<{ data: ActivityItem[] }>(
      `/api/proxy/orders/api/activities${buildQuery({
        res_model: resModel,
        res_id: resId,
        state: extra?.state,
        mine: extra?.mine ? 1 : undefined,
      })}`
    ),
  createActivity: (body: {
    res_model: string;
    res_id: string;
    activity_type: "call" | "email" | "meeting" | "todo";
    summary: string;
    due_date?: string;
  }) =>
    apiFetch<ActivityItem>("/api/proxy/orders/api/activities", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  completeActivity: (id: number) =>
    apiFetch<ActivityItem>(`/api/proxy/orders/api/activities/${id}/complete`, { method: "PATCH" }),

  // RBAC Users & Roles
  listUsers: (params?: {
    page?: number;
    per_page?: number;
    search?: string;
    role?: string;
    type?: "staff" | "customer";
  }) =>
    apiFetch<{ data: ManagedUser[]; meta?: PaginationMeta }>(
      `/api/proxy/orders/api/users${buildQuery(params)}`
    ),
  createUser: (body: {
    name: string;
    email: string;
    password: string;
    role?: UserRoleName;
    role_ids?: number[];
    custom_role_id?: number | null;
    avatar_url?: string | null;
    permission_overrides?: Array<{ key: string; effect: "grant" | "revoke" }>;
  }) =>
    apiFetch<ManagedUser>("/api/proxy/orders/api/users", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateUser: (
    id: number,
    body: Partial<{
      name: string;
      role: UserRoleName;
      role_ids: number[];
      custom_role_id: number | null;
      clear_custom_role: boolean;
      avatar_url: string | null;
      is_active: boolean;
      password: string;
      permission_overrides: Array<{ key: string; effect: "grant" | "revoke" }>;
    }>
  ) =>
    apiFetch<ManagedUser>(`/api/proxy/orders/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deactivateUser: (id: number) =>
    apiFetch<{ deactivated: boolean }>(`/api/proxy/orders/api/users/${id}`, { method: "DELETE" }),
  listPermissions: () =>
    cachedRead("rbac:permissions", 30_000, () =>
      apiFetch<{ data: PermissionDef[] }>("/api/proxy/orders/api/permissions")
    ),
  listRoles: () =>
    cachedRead("rbac:roles", 15_000, () => apiFetch<{ data: RoleDef[] }>("/api/proxy/orders/api/roles")),
  createRole: (body: { name: string; description?: string; color?: string; permissions?: string[] }) =>
    apiFetch<RoleDef>("/api/proxy/orders/api/roles", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRole: (
    id: number,
    body: { name?: string; description?: string | null; color?: string; permissions?: string[] }
  ) =>
    apiFetch<RoleDef>(`/api/proxy/orders/api/roles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteRole: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/roles/${id}`, { method: "DELETE" }),
  addRoleMember: (roleId: number, userId: number) =>
    apiFetch<RoleDef>(`/api/proxy/orders/api/roles/${roleId}/members`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    }),
  removeRoleMember: (roleId: number, userId: number) =>
    apiFetch<RoleDef>(`/api/proxy/orders/api/roles/${roleId}/members/${userId}`, {
      method: "DELETE",
    }),

  // Staff Invitations
  listStaffInvitations: () =>
    apiFetch<{ data: StaffInvitationItem[] }>("/api/proxy/orders/api/staff/invitations"),
  createStaffInvitation: (body: { name: string; email: string; role_ids: number[] }) =>
    apiFetch<{
      invitation: StaffInvitationItem;
      invite_url: string;
      telegram_invite_url?: string | null;
    }>("/api/proxy/orders/api/staff/invitations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  revokeStaffInvitation: (id: number) =>
    apiFetch<{ revoked: boolean }>(`/api/proxy/orders/api/staff/invitations/${id}`, {
      method: "DELETE",
    }),

  // Payments (Stripe Sandbox In-App Intent + Checkout & CutLuy KHQR USD)
  createStripeCheckout: (orderRef: string, idempotencyKey?: string) =>
    apiFetch<PaymentCheckoutResponse>("/api/proxy/orders/api/payments/stripe/checkout", {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      body: JSON.stringify({ order_ref: orderRef }),
    }),
  verifyStripeSession: (sessionId: string, orderRef?: string) =>
    apiFetch<PaymentStatusResponse>(
      `/api/proxy/orders/api/payments/stripe/verify${buildQuery({ session_id: sessionId, order_ref: orderRef })}`
    ),
  createStripeIntent: (orderRef: string, idempotencyKey?: string) =>
    apiFetch<StripeIntentResponse>("/api/proxy/orders/api/payments/stripe/intent", {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      body: JSON.stringify({ order_ref: orderRef }),
    }),
  verifyStripeIntent: (paymentIntentId: string, orderRef?: string) =>
    apiFetch<PaymentStatusResponse>(
      `/api/proxy/orders/api/payments/stripe/verify-intent${buildQuery({ payment_intent_id: paymentIntentId, order_ref: orderRef })}`
    ),
  createCutLuyPayment: (orderRef: string, idempotencyKey?: string) =>
    apiFetch<PaymentCheckoutResponse>("/api/proxy/orders/api/payments/cutluy/create", {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      body: JSON.stringify({ order_ref: orderRef }),
    }),
  getPaymentStatus: (orderRef: string, refresh = false) =>
    apiFetch<PaymentStatusResponse>(
      `/api/proxy/orders/api/payments/status/${encodeURIComponent(orderRef)}${refresh ? "?refresh=1" : ""}`
    ),
  getCutLuyUsage: () =>
    apiFetch<{
      plan?: string;
      limit?: number;
      used?: number;
      remaining?: number;
      period_start?: string;
      period_end?: string;
    }>("/api/proxy/orders/api/payments/cutluy/usage"),

  // Onboarding, Settings, Account & Scheduled Jobs
  onboardingStatus: () =>
    apiFetch<{ completed: boolean; settings: PlatformSettings }>(
      "/api/proxy/orders/api/onboarding/status"
    ),
  completeOnboarding: (body: {
    company_name: string;
    company_logo_url?: string;
    currency: string;
    default_tax_rate?: number;
    country_code: string;
    timezone?: string;
    default_warehouse_code?: string;
    default_warehouse_name?: string;
    default_supplier_name?: string;
    default_supplier_email?: string;
    auto_replenish_enabled?: boolean;
    s3_enabled?: boolean;
    telegram_bot_username?: string;
  }) =>
    apiFetch<{ completed: boolean; settings: PlatformSettings }>(
      "/api/proxy/orders/api/onboarding/complete",
      { method: "POST", body: JSON.stringify(body) }
    ),
  getSettings: () => apiFetch<{ settings: PlatformSettings }>("/api/proxy/orders/api/settings"),
  updateSettings: (body: Partial<PlatformSettings> & { smtp_password?: string }) =>
    apiFetch<{ settings: PlatformSettings }>("/api/proxy/orders/api/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  sendTestEmail: (to: string) =>
    apiFetch<{ ok: boolean; message: string }>("/api/proxy/orders/api/settings/test-email", {
      method: "POST",
      body: JSON.stringify({ to }),
    }),
  updateProfile: (body: { name?: string; avatar_url?: string | null }) =>
    apiFetch<AuthUser>("/api/proxy/orders/api/account/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  changePassword: (body: {
    current_password: string;
    new_password: string;
    new_password_confirmation: string;
  }) =>
    apiFetch<{ updated: boolean }>("/api/proxy/orders/api/account/password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listSessions: () => apiFetch<{ data: SessionInfo[] }>("/api/proxy/orders/api/account/sessions"),
  revokeSession: (id: number) =>
    apiFetch<{ revoked: boolean }>(`/api/proxy/orders/api/account/sessions/${id}`, {
      method: "DELETE",
    }),
  revokeOtherSessions: () =>
    apiFetch<{ revoked_count: number }>("/api/proxy/orders/api/account/sessions/revoke-others", {
      method: "POST",
    }),
  getRedisStats: () => apiFetch<RedisStats>("/api/proxy/orders/api/settings/redis-stats"),
  getCart: () =>
    apiFetch<{ items: CartItemDTO[]; ttl_seconds: number; storage: string }>("/api/cart"),
  saveCart: (items: CartItemDTO[]) =>
    apiFetch<{ items: CartItemDTO[]; ttl_seconds: number; storage: string }>("/api/cart", {
      method: "PUT",
      body: JSON.stringify({ items }),
    }),
  clearCart: () =>
    apiFetch<{ cleared: boolean; items: CartItemDTO[] }>("/api/cart", {
      method: "DELETE",
    }),
  listScheduledJobs: () =>
    apiFetch<{ data: ScheduledJobItem[] }>("/api/proxy/orders/api/scheduled-jobs"),
  runScheduledJob: (code: string) =>
    apiFetch<ScheduledJobItem>(`/api/proxy/orders/api/scheduled-jobs/${encodeURIComponent(code)}/run`, {
      method: "POST",
    }),

  // Isolated Integrations & Secrets Vault (Super Admin)
  listIntegrations: () =>
    apiFetch<{ data: IntegrationProviderItem[] }>("/api/proxy/integrations/api/v1/integrations"),
  listIntegrationCredentials: () =>
    apiFetch<{ data: ActiveCredentialRow[] }>("/api/proxy/integrations/api/v1/integrations/credentials"),
  updateIntegration: (
    provider: string,
    body: {
      enabled: boolean;
      public_config: Record<string, string>;
      secrets: Record<string, string>;
      clear_secrets?: string[];
    }
  ) =>
    apiFetch<{ saved: boolean; provider: string }>(
      `/api/proxy/integrations/api/v1/integrations/${encodeURIComponent(provider)}`,
      { method: "PUT", body: JSON.stringify(body) }
    ),
  deleteIntegration: (provider: string) =>
    apiFetch<{ deleted: boolean; provider: string }>(
      `/api/proxy/integrations/api/v1/integrations/${encodeURIComponent(provider)}`,
      { method: "DELETE" }
    ),
  testIntegration: (provider: string) =>
    apiFetch<{ ok: boolean; message: string; latency_ms: number; details?: Record<string, unknown> }>(
      `/api/proxy/integrations/api/v1/integrations/${encodeURIComponent(provider)}/test`,
      { method: "POST" }
    ),
  revealIntegrationCredential: (provider: string, key: string) =>
    apiFetch<{ value: string }>("/api/proxy/integrations/api/v1/integrations/reveal", {
      method: "POST",
      body: JSON.stringify({ provider, key }),
    }),

  // CRM Pipeline & External Lead Capture
  submitPublicInquiry: (body: {
    name: string;
    contact_name: string;
    partner_name?: string;
    email_from: string;
    phone?: string;
    country_code?: string;
    description?: string;
    expected_revenue?: number;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    company_website_hp?: string;
  }) =>
    apiFetch<{ reference: string; status: string }>("/api/crm/inquiry", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getCrmMeta: () =>
    cachedRead("crm:meta", 15_000, () => apiFetch<CrmMeta>("/api/proxy/orders/api/crm/meta")),
  listCrmLeads: (params?: {
    type?: "lead" | "opportunity";
    won_status?: "pending" | "won" | "lost";
    active?: "1" | "0" | "all";
    stage_id?: number;
    team_id?: number;
    user_id?: number;
    partner_id?: number;
    priority?: number;
    tag_id?: number;
    mine?: boolean;
    unassigned?: boolean;
    rotting?: boolean;
    search?: string;
    page?: number;
    per_page?: number | "all";
  }) =>
    apiFetch<{ data: CrmLead[]; meta: PaginationMeta }>(
      `/api/proxy/orders/api/crm/leads${buildQuery(params as Record<string, string | number | boolean | undefined>)}`
    ),
  getCrmLead: (id: number) => apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}`),
  createCrmLead: (body: Partial<CrmLead> & { name: string; tag_ids?: number[] }) =>
    apiFetch<CrmLead>("/api/proxy/orders/api/crm/leads", { method: "POST", body: JSON.stringify(body) }),
  updateCrmLead: (id: number, body: Partial<CrmLead> & { tag_ids?: number[] }) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  archiveCrmLead: (id: number) =>
    apiFetch<{ archived: boolean; id: number }>(`/api/proxy/orders/api/crm/leads/${id}`, { method: "DELETE" }),
  moveCrmLeadStage: (id: number, stageId: number) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/stage`, {
      method: "POST",
      body: JSON.stringify({ stage_id: stageId }),
    }),
  markCrmLeadWon: (id: number) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/won`, { method: "POST" }),
  markCrmLeadLost: (id: number, body: { lost_reason_id?: number | null; lost_feedback?: string }) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/lost`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  restoreCrmLead: (id: number) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/restore`, { method: "POST" }),
  convertCrmLead: (
    id: number,
    body: {
      action: "convert" | "merge";
      partner_action: "create" | "exist" | "nothing";
      partner_id?: number;
      user_id?: number | null;
      team_id?: number | null;
      duplicated_lead_ids?: number[];
      target_lead_id?: number;
    }
  ) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/convert`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listCrmDuplicates: (id: number) =>
    apiFetch<{ data: CrmLead[] }>(`/api/proxy/orders/api/crm/leads/${id}/duplicates`),
  mergeCrmLeads: (leadIds: number[], targetId?: number) =>
    apiFetch<CrmLead>("/api/proxy/orders/api/crm/leads/merge", {
      method: "POST",
      body: JSON.stringify({ lead_ids: leadIds, target_id: targetId }),
    }),
  createCrmQuotation: (
    id: number,
    body: {
      template_id?: number;
      sku?: string;
      quantity?: number;
      lines?: Array<{ sku: string; quantity: number; discount?: number }>;
      note?: string;
      validity_date?: string;
    }
  ) =>
    apiFetch<{ order_id: number; order_name: string; amount_total: number; opportunity: CrmLead }>(
      `/api/proxy/orders/api/crm/leads/${id}/quotations`,
      { method: "POST", body: JSON.stringify(body) }
    ),
  launchCrmActivityPlan: (id: number, planId: number) =>
    apiFetch<{ created: number }>(`/api/proxy/orders/api/crm/leads/${id}/activity-plan`, {
      method: "POST",
      body: JSON.stringify({ plan_id: planId }),
    }),
  addCrmLeadNote: (id: number, body: { body: string; channel?: "note" | "email"; subject?: string }) =>
    apiFetch<Record<string, unknown>>(`/api/proxy/orders/api/crm/leads/${id}/notes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  recomputeCrmProbability: (id: number) =>
    apiFetch<CrmLead>(`/api/proxy/orders/api/crm/leads/${id}/recompute-probability`, { method: "POST" }),
  getCrmAnalytics: (params?: { team_id?: number; user_id?: number }) =>
    apiFetch<CrmAnalytics>(`/api/proxy/orders/api/crm/analytics${buildQuery(params)}`),
  assignTeamLeads: (teamId: number) =>
    apiFetch<{ assigned_count: number }>(`/api/proxy/orders/api/crm/teams/${teamId}/assign-leads`, {
      method: "POST",
    }),
  createCrmStage: (body: Partial<CrmStage> & { name: string }) =>
    apiFetch<CrmStage>("/api/proxy/orders/api/crm/stages", { method: "POST", body: JSON.stringify(body) }),
  updateCrmStage: (id: number, body: Partial<CrmStage>) =>
    apiFetch<CrmStage>(`/api/proxy/orders/api/crm/stages/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCrmStage: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/crm/stages/${id}`, { method: "DELETE" }),
  createCrmLostReason: (name: string) =>
    apiFetch<CrmLostReason>("/api/proxy/orders/api/crm/lost-reasons", { method: "POST", body: JSON.stringify({ name }) }),
  deleteCrmLostReason: (id: number) =>
    apiFetch<{ archived: boolean }>(`/api/proxy/orders/api/crm/lost-reasons/${id}`, { method: "DELETE" }),
  createCrmRecurringPlan: (body: { name: string; number_of_months: number; sequence?: number }) =>
    apiFetch<CrmRecurringPlan>("/api/proxy/orders/api/crm/recurring-plans", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteCrmRecurringPlan: (id: number) =>
    apiFetch<{ archived: boolean }>(`/api/proxy/orders/api/crm/recurring-plans/${id}`, { method: "DELETE" }),
  createCrmTag: (body: { name: string; color?: string }) =>
    apiFetch<CrmTag>("/api/proxy/orders/api/crm/tags", { method: "POST", body: JSON.stringify(body) }),
  deleteCrmTag: (id: number) =>
    apiFetch<{ deleted: boolean }>(`/api/proxy/orders/api/crm/tags/${id}`, { method: "DELETE" }),
  updateCrmTeam: (
    id: number,
    body: Partial<SalesTeam> & {
      members?: Array<{ user_id: number; assignment_max: number; assignment_optout?: boolean }>;
    }
  ) =>
    apiFetch<SalesTeam>(`/api/proxy/orders/api/crm/teams/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateCrmSettings: (body: Partial<CrmSettingsFlags> & { recompute_pls?: boolean }) =>
    apiFetch<{ settings: CrmSettingsFlags; recomputed_leads: number }>("/api/proxy/orders/api/crm/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};
