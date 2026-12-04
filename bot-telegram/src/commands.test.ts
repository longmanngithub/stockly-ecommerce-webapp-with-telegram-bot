import { describe, expect, it, vi } from "vitest";
import type { StocklyClient } from "./api.js";
import { handleBotCommand } from "./commands.js";

function makeMockClient(): StocklyClient {
  return {
    listProducts: vi.fn().mockResolvedValue([
      {
        id: 1,
        sku: "SKU-1",
        name: "Phone (3a) Pro",
        category_name: "Phones",
        price: 108.3,
        old_price: 114,
        free_qty: 118,
        qty_available: 118,
        reserved_qty: 0,
        min_qty: 30,
        is_low_stock: false,
        image_url: "/products/phone-3a-pro.png",
      },
      {
        id: 2,
        sku: "SKU-2",
        name: "Ear (3a)",
        category_name: "Audio",
        price: 99,
        old_price: 99,
        free_qty: 42,
        qty_available: 42,
        reserved_qty: 0,
        min_qty: 10,
        is_low_stock: false,
        image_url: "/products/ear-3a.png",
      },
    ]),
    getProduct: vi.fn().mockResolvedValue({
      id: 8,
      sku: "SKU-8",
      name: "Phone (2)",
      category_name: "Phones",
      price: 175,
      old_price: 195,
      free_qty: 14,
      qty_available: 14,
      reserved_qty: 0,
      min_qty: 20,
      is_low_stock: true,
    }),
    getPrice: vi.fn().mockResolvedValue({
      sku: "SKU-1",
      quantity: 5,
      pricelist_name: "Public Retail Pricelist (USD)",
      base_price: 108.3,
      unit_price: 97.47,
      discount_pct: 10,
    }),
    listQuants: vi.fn().mockResolvedValue([
      { sku: "SKU-1", product_name: "Phone (3a) Pro", quantity: 118, reserved_quantity: 2, available_quantity: 116 },
    ]),
    listLowStock: vi.fn().mockResolvedValue([
      {
        sku: "SKU-8",
        product_name: "Phone (2)",
        qty_on_hand: 14,
        qty_forecast: 14,
        product_min_qty: 20,
        qty_to_order: 66,
        is_low_stock: true,
      },
    ]),
    linkTelegram: vi.fn().mockResolvedValue({
      linked: true,
      partner: { name: "Elena Vance", email: "elena@atelier.us" },
    }),
    issueLoginCode: vi.fn().mockResolvedValue({
      code: "482910",
      expires_at: "2026-12-03T13:00:00Z",
    }),
    placeOrder: vi.fn().mockResolvedValue({
      id: 42,
      name: "SO00042",
      partner_name: "Elena Vance",
      country_code: "US",
      state: "sale",
      delivery_status: "pending",
      amount_total: 216.6,
      picking_ref: "WH/OUT/00042",
    }),
    listOrders: vi.fn().mockResolvedValue([
      {
        id: 42,
        name: "SO00042",
        partner_name: "Elena Vance",
        country_code: "US",
        state: "sale",
        delivery_status: "pending",
        amount_total: 216.6,
      },
    ]),
    getOrder: vi.fn().mockResolvedValue({
      id: 42,
      name: "SO00042",
      partner_name: "Elena Vance",
      country_code: "US",
      state: "sale",
      delivery_status: "full",
      amount_total: 216.6,
      picking_ref: "WH/OUT/00042",
    }),
    cancelOrder: vi.fn().mockResolvedValue({
      id: 42,
      name: "SO00042",
      partner_name: "Elena Vance",
      country_code: "US",
      state: "cancel",
      delivery_status: "pending",
      amount_total: 216.6,
    }),
    getDailySales: vi.fn().mockResolvedValue([
      { day: "2026-12-03", sku: "SKU-1", product_name: "Phone (3a) Pro", units: 5, revenue: 541.5 },
    ]),
    getSummary: vi.fn().mockResolvedValue({
      total_orders: 12,
      total_customers: 8,
      total_revenue: 3450.0,
      cancelled_orders: 1,
      orders_delta_pct: 15.2,
      revenue_delta_pct: 21.0,
    }),
    listSuppliers: vi.fn().mockResolvedValue([
      { id: 1, name: "Shenzhen Precision Acoustics", code: "SUP-SPA", lead_time_days: 5, sku_count: 5 },
    ]),
    runReplenishment: vi.fn().mockResolvedValue({
      items_ordered: 1,
      purchase_orders: [{ name: "PO00001", supplier_name: "Shenzhen Precision Acoustics", amount_total: 420 }],
    }),
    decideTelegramLogin: vi.fn().mockResolvedValue({
      status: "approved",
      user_name: "Elena",
      role: "customer",
    }),
    acceptStaffInvitation: vi.fn().mockResolvedValue({
      accepted: true,
      user: { id: 9, name: "Invited Staff", email: "staff@stockly.io", role: "sales_manager", roles: ["sales_manager"] },
    }),
  };
}

describe("Telegram Bot Customer & Admin Commands", () => {
  it("handles customer browse, stock, price, order, track, and cancel", async () => {
    const client = makeMockClient();
    const ctx = { chatId: "1001", username: "elena", adminChatIds: ["9999"] };

    const catalog = await handleBotCommand("/products", ctx, client);
    expect(catalog.text).toContain("Phone (3a) Pro");

    const stock = await handleBotCommand("/stock SKU-8", ctx, client);
    expect(stock.text).toContain("LOW");

    const price = await handleBotCommand("/price SKU-1 5", ctx, client);
    expect(price.text).toContain("97.47");

    const order = await handleBotCommand("/order SKU-1 2", ctx, client);
    expect(order.text).toContain("SO00042");
    expect(client.placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({ sku: "SKU-1", quantity: 2, chatId: "1001" })
    );

    const track = await handleBotCommand("/track SO00042", ctx, client);
    expect(track.text).toContain("FULL");

    const cancel = await handleBotCommand("/cancel SO00042", ctx, client);
    expect(cancel.text).toContain("CANCELLED");
    expect(client.cancelOrder).toHaveBeenCalledWith("SO00042");

    const login = await handleBotCommand("/login", ctx, client);
    expect(login.text).toContain("482910");
  });

  it("blocks unauthorized users from admin commands and serves authorized admins", async () => {
    const client = makeMockClient();

    const denied = await handleBotCommand("/admin_stats", { chatId: "1001", adminChatIds: ["9999"] }, client);
    expect(denied.text).toContain("FORBIDDEN");

    const adminCtx = { chatId: "9999", adminChatIds: ["9999"] };
    const lowStock = await handleBotCommand("/admin_lowstock", adminCtx, client);
    expect(lowStock.text).toContain("SKU-8");

    const sales = await handleBotCommand("/admin_sales", adminCtx, client);
    expect(sales.text).toContain("SKU-1");

    const stats = await handleBotCommand("/admin_stats", adminCtx, client);
    expect(stats.text).toContain("3450.00");

    const sups = await handleBotCommand("/suppliers", adminCtx, client);
    expect(sups.text).toContain("Shenzhen Precision Acoustics");

    const rep = await handleBotCommand("/replenish", adminCtx, client);
    expect(rep.text).toContain("PO00001");
  });

  it("supports role-adaptive welcome, visual product pagination, conversational prompts, and HTML safety", async () => {
    const client = makeMockClient();

    // 1. Customer /start hides admin controls & skips web_app buttons on non-HTTPS URLs
    const custStart = await handleBotCommand(
      "/start",
      { chatId: "1001", adminChatIds: ["9999"], frontendUrl: "http://localhost:3000" },
      client
    );
    expect(custStart.keyboardMode).toBe("customer");
    expect(custStart.text).toContain("Welcome to Stockly");
    expect(custStart.text).not.toContain("STOCKLY //");
    expect(custStart.text).not.toContain("/admin_stats");
    const hasWebAppLocal = (custStart.buttons || []).flat().some((b) => Boolean(b.webAppUrl));
    expect(hasWebAppLocal).toBe(false);

    // 2. HTTPS frontendUrl enables Mini App openers & Admin Ops mode switches cleanly
    const adminHttpsStart = await handleBotCommand(
      "/start",
      { chatId: "9999", adminChatIds: ["9999"], frontendUrl: "https://stockly.ngrok-free.app" },
      client
    );
    expect(adminHttpsStart.keyboardMode).toBe("admin_ops");
    expect(
      (adminHttpsStart.buttons || []).flat().some((b) => b.webAppUrl === "https://stockly.ngrok-free.app/")
    ).toBe(true);

    const switched = await handleBotCommand(
      "/mode shop",
      { chatId: "9999", adminChatIds: ["9999"], mode: "ops", frontendUrl: "https://stockly.ngrok-free.app" },
      client
    );
    expect(switched.keyboardMode).toBe("admin_shop");

    // 3. Visual product card carousel with pagination & editInPlace
    const card0 = await handleBotCommand(
      "/products",
      { chatId: "1001", adminChatIds: ["9999"], frontendUrl: "https://stockly.ngrok-free.app" },
      client
    );
    expect(card0.photoUrl).toBe("/products/phone-3a-pro.png");
    expect(card0.text).toContain("Card 1/2");
    expect(card0.editInPlace).toBe(false);

    const card1 = await handleBotCommand(
      "cat:view:1:",
      { chatId: "1001", adminChatIds: ["9999"], frontendUrl: "https://stockly.ngrok-free.app" },
      client
    );
    expect(card1.photoUrl).toBe("/products/ear-3a.png");
    expect(card1.text).toContain("Card 2/2");
    expect(card1.editInPlace).toBe(true);

    // 4. Conversational keyboard search prompt & pending resolution
    const searchPrompt = await handleBotCommand(
      "🔍 Search",
      { chatId: "1001", adminChatIds: ["9999"] },
      client
    );
    expect(searchPrompt.setPending).toEqual({ action: "search" });

    const searchResult = await handleBotCommand(
      "Ear",
      {
        chatId: "1001",
        adminChatIds: ["9999"],
        pendingState: { action: "search", expiresAt: Date.now() + 60000 },
      },
      client
    );
    expect(searchResult.setPending).toBeNull();
    expect(client.listProducts).toHaveBeenCalledWith("Ear");

    // 5. HTML escaping prevents tag injection in catalog searches
    const emptySearch = await handleBotCommand(
      "/products <script>alert(1)</script>",
      { chatId: "1001", adminChatIds: ["9999"] },
      { ...client, listProducts: vi.fn().mockResolvedValue([]) }
    );
    expect(emptySearch.text).toContain("&lt;script&gt;");
    expect(emptySearch.text).not.toContain("<script>");
  });

  it("enforces fine-grained permissions, rejects uninvited admins, and handles login/invite approvals", async () => {
    const client = makeMockClient();

    // 1. Unlinked customer identity cannot access admin operations
    const unlinkedReply = await handleBotCommand(
      "/admin_orders",
      {
        chatId: "1001",
        identity: {
          linked: false,
          is_staff: false,
          role: "customer",
          roles: ["customer"],
          permissions: ["catalog.read"],
          orders_count: 0,
        },
      },
      client
    );
    expect(unlinkedReply.text).toContain("FORBIDDEN");

    // 2. Staff with `orders.read` only can view `/admin_orders`, but is denied `/replenish` and `/admin_stats`
    const salesClerkCtx = {
      chatId: "2002",
      identity: {
        linked: true,
        is_staff: true,
        role: "salesman",
        roles: ["salesman"],
        permissions: ["catalog.read", "orders.read"],
        orders_count: 0,
      },
    };
    const ordersOk = await handleBotCommand("/admin_orders", salesClerkCtx, client);
    expect(ordersOk.text).toContain("SO00042");

    const repDenied = await handleBotCommand("/replenish", salesClerkCtx, client);
    expect(repDenied.text).toContain("PERMISSION DENIED");
    expect(repDenied.text).toContain("purchasing.receive");

    const statsDenied = await handleBotCommand("/admin_stats", salesClerkCtx, client);
    expect(statsDenied.text).toContain("PERMISSION DENIED");
    expect(statsDenied.text).toContain("reports.read");

    // 3. `/start login_<token>` asks for approval and `tgauth:approve:` confirms login
    const loginPrompt = await handleBotCommand(
      "/start login_abc123token",
      { chatId: "1001", firstName: "Elena" },
      client
    );
    expect(loginPrompt.text).toContain("SIGN-IN APPROVAL REQUEST");
    expect(loginPrompt.buttons?.flat().some((b) => b.callbackData === "tgauth:approve:abc123token")).toBe(true);

    const loginApprove = await handleBotCommand(
      "tgauth:approve:abc123token",
      { chatId: "1001", firstName: "Elena" },
      client
    );
    expect(loginApprove.text).toContain("WEB SIGN-IN APPROVED");
    expect(client.decideTelegramLogin).toHaveBeenCalledWith("abc123token", "approve", "1001", undefined, "Elena");

    // 4. `/start invite_<token>` accepts staff invitation via bot
    const invPrompt = await handleBotCommand(
      "/start invite_invtoken99",
      { chatId: "3003", firstName: "Sora" },
      client
    );
    expect(invPrompt.text).toContain("STOCKLY STAFF INVITATION");
    expect(invPrompt.buttons?.flat().some((b) => b.callbackData === "tginvite:accept:invtoken99")).toBe(true);

    const invAccept = await handleBotCommand(
      "tginvite:accept:invtoken99",
      { chatId: "3003", firstName: "Sora" },
      client
    );
    expect(invAccept.text).toContain("STAFF INVITATION ACCEPTED");
    expect(invAccept.keyboardMode).toBe("admin_ops");
    expect(client.acceptStaffInvitation).toHaveBeenCalledWith("invtoken99", "3003", undefined, "Sora");

    // 5. Multi-role user holding both customer and admin gets full Operations Mode access
    const multiRoleCtx = {
      chatId: "4004",
      firstName: "MultiAdmin",
      identity: {
        linked: true,
        is_staff: true,
        role: "admin",
        roles: ["customer", "admin"],
        role_names: ["Storefront Customer", "Operations Administrator"],
        permissions: ["catalog.read", "orders.read", "inventory.read", "purchasing.receive", "reports.read"],
        orders_count: 2,
      },
    };
    const multiAdminStart = await handleBotCommand("/start", multiRoleCtx, client);
    expect(multiAdminStart.keyboardMode).toBe("admin_ops");
    const multiAdminMenu = await handleBotCommand("/admin", multiRoleCtx, client);
    expect(multiAdminMenu.text).toContain("STORE MANAGEMENT CONSOLE");
    expect(multiAdminMenu.keyboardMode).toBe("admin_ops");
    const multiAcct = await handleBotCommand("/account", multiRoleCtx, client);
    expect(multiAcct.text).toContain("Operations Administrator");
    expect(multiAcct.text).toContain("5 granted");
  });
});
