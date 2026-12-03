"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Send } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { apiFetch, type NotificationItem } from "@/lib/api";

interface ChatTurn {
  id: string;
  role: "customer" | "admin";
  command: string;
  reply: string;
  buttons?: Array<Array<{ label: string; callbackData: string }>>;
}

const CUSTOMER_PRESETS = [
  "/products",
  "/stock SKU-1",
  "/price SKU-1 5",
  "/order SKU-1 1",
  "/orders",
];

const ADMIN_PRESETS = [
  "/admin_orders",
  "/admin_inventory",
  "/admin_lowstock",
  "/admin_sales",
  "/admin_stats",
];

export default function BotPage() {
  const [role, setRole] = useState<"customer" | "admin">("customer");
  const [command, setCommand] = useState("/products");
  const [botHealth, setBotHealth] = useState<{ telegram_live: boolean; admin_configured: boolean } | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    const [hRes, nRes] = await Promise.allSettled([
      apiFetch<{ telegram_live: boolean; admin_configured: boolean }>("/api/proxy/bot/health"),
      apiFetch<{ data: NotificationItem[] }>("/api/proxy/orders/api/notifications"),
    ]);
    if (hRes.status === "fulfilled") setBotHealth(hRes.value);
    if (nRes.status === "fulfilled") setNotifications(nRes.value.data || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sendCommand = async (cmdText: string) => {
    const trimmed = cmdText.trim();
    if (!trimmed) return;
    setRunning(true);
    try {
      const res = await apiFetch<{
        text: string;
        buttons?: Array<Array<{ label: string; callbackData: string }>>;
      }>("/api/proxy/bot/simulate", {
        method: "POST",
        body: JSON.stringify({ command: trimmed, role }),
      });
      setHistory((cur) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          role,
          command: trimmed,
          reply: res.text,
          buttons: res.buttons,
        },
        ...cur,
      ]);
      await load();
    } catch (err) {
      setHistory((cur) => [
        {
          id: `${Date.now()}`,
          role,
          command: trimmed,
          reply: `[ERROR] ${err instanceof Error ? err.message : "bot offline"}`,
        },
        ...cur,
      ]);
    } finally {
      setRunning(false);
    }
  };

  return (
    <AppShell
      title="Telegram Bot & Alerts"
      subtitle="CUSTOMER SHOPPING × ADMIN MONITORING × MAIL/TELEGRAM OUTBOX"
    >
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <span className="px-3 py-1 rounded-full border border-[var(--border-visible)] font-mono-tech text-[11px]">
          TELEGRAM BOT:{" "}
          <strong className={botHealth?.telegram_live ? "text-[var(--success)]" : "text-[var(--warning)]"}>
            {botHealth?.telegram_live ? "LIVE POLLING" : "SIMULATOR READY (ADD TOKEN IN .ENV)"}
          </strong>
        </span>
        <span className="px-3 py-1 rounded-full border border-[var(--border-visible)] font-mono-tech text-[11px]">
          ADMIN CHATS: {botHealth?.admin_configured ? "CONFIGURED" : "DEMO MODE"}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Interactive Telegram Command Console */}
        <section className="lg:col-span-7 nd-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-medium text-[var(--text-display)]">
              Interactive Bot Console
            </h2>
            <div className="inline-flex rounded-full border border-[var(--border-visible)] p-0.5">
              {(["customer", "admin"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRole(r);
                    setCommand(r === "admin" ? "/admin_stats" : "/products");
                  }}
                  className={`h-8 px-4 rounded-full font-mono-tech text-[10px] uppercase tracking-[0.08em] ${
                    role === r
                      ? "bg-[var(--text-display)] text-[var(--black)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(role === "customer" ? CUSTOMER_PRESETS : ADMIN_PRESETS).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setCommand(preset);
                  void sendCommand(preset);
                }}
                className="px-3 py-1.5 rounded-full border border-[var(--border-visible)] font-mono-tech text-[11px] hover:border-[var(--text-display)]"
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCommand(command);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              aria-label="Telegram command input"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="/order SKU-1 2"
              className="flex-1 h-11 px-4 rounded-full border border-[var(--border-visible)] bg-[var(--black)] font-mono-tech text-xs"
            />
            <button type="submit" disabled={running} className="nd-btn-primary">
              <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
              {running ? "Running" : "Send"}
            </button>
          </form>

          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {history.length === 0 ? (
              <div className="py-12 text-center font-mono-tech text-xs text-[var(--text-disabled)]">
                [CLICK A COMMAND ABOVE OR TYPE /HELP TO TEST LIVE BACKEND FLOWS]
              </div>
            ) : (
              history.map((turn) => (
                <div key={turn.id} className="p-4 rounded-xl border border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--text-secondary)]">
                    <span>{turn.role.toUpperCase()} &gt; {turn.command}</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono-tech text-xs text-[var(--text-primary)] leading-relaxed">
                    {turn.reply}
                  </pre>
                  {turn.buttons && turn.buttons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {turn.buttons.flat().map((btn) => (
                        <button
                          key={btn.callbackData}
                          type="button"
                          onClick={() => void sendCommand(btn.callbackData)}
                          className="px-3 py-1 rounded-full border border-[var(--border-visible)] font-mono-tech text-[10px] hover:border-[var(--text-display)]"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Mail & Telegram Outbound Log */}
        <section className="lg:col-span-5 nd-card p-5">
          <h2 className="text-base font-medium text-[var(--text-display)] mb-1">
            Outbound Notification Feed
          </h2>
          <p className="label-tech mb-4">ODOO MAIL.MESSAGE × TELEGRAM ALERTS</p>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {notifications.map((n) => (
              <div key={n.id} className="p-3 rounded-xl border border-[var(--border)] text-xs">
                <div className="flex items-center justify-between font-mono-tech text-[10px] text-[var(--text-secondary)]">
                  <span>{n.channel.toUpperCase()} · {n.status.toUpperCase()}</span>
                  <span>{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <div className="font-medium text-[var(--text-display)] mt-1">{n.subject}</div>
                <div className="text-[var(--text-secondary)] mt-0.5 whitespace-pre-line">{n.body}</div>
              </div>
            ))}
            {notifications.length === 0 && (
              <div className="py-10 text-center font-mono-tech text-xs text-[var(--text-disabled)]">
                [NO DISPATCHED ALERTS YET]
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
