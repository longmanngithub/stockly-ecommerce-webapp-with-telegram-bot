import { describe, expect, it, vi } from "vitest";
import type { StocklyClient } from "./api.js";
import { handleBotCommand } from "./commands.js";

function makeMockClient(): StocklyClient {
  return {
    listProducts: vi.fn().mockResolvedValue([
      {
        id: 1,
        sku: "SKU-1",
        name: "Jacquemus Largo",
        category_name: "T-shirts",
        price: 108.3,
        old_price: 114,
        free_qty: 118,
        qty_available: 118,
        reserved_qty: 0,
        min_qty: 30,
        is_low_stock: false,
      },
    ]),
    getProduct: vi.fn().mockResolvedValue({
      id: 8,
      sku: "SKU-8",
      name: "Atelier Puffer Vest",
      category_name: "Jackets",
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
      { sku: "SKU-1", product_name: "Jacquemus Largo", quantity: 118, reserved_quantity: 2, available_quantity: 116 },
    ]),
    listLowStock: vi.fn().mockResolvedValue([
      {
        sku: "SKU-8",
        product_name: "Atelier Puffer Vest",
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
      { day: "2026-12-03", sku: "SKU-1", product_name: "Jacquemus Largo", units: 5, revenue: 541.5 },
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
      { id: 1, name: "Atelier Textile Mill", code: "SUP-ATM", lead_time_days: 4, sku_count: 4 },
    ]),
    runReplenishment: vi.fn().mockResolvedValue({
      items_ordered: 1,
      purchase_orders: [{ name: "PO00001", supplier_name: "Atelier Textile Mill", amount_total: 420 }],
    }),
  };
}

describe("Telegram Bot Customer & Admin Commands", () => {
  it("handles customer browse, stock, price, order, track, and cancel", async () => {
    const client = makeMockClient();
    const ctx = { chatId: "1001", username: "elena", adminChatIds: ["9999"] };

    const catalog = await handleBotCommand("/products", ctx, client);
    expect(catalog.text).toContain("Jacquemus Largo");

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
    expect(sups.text).toContain("Atelier Textile Mill");

    const rep = await handleBotCommand("/replenish", adminCtx, client);
    expect(rep.text).toContain("PO00001");
  });
});
