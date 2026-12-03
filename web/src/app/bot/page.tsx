"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Send, Terminal } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api, parseApiError, type NotificationItem, type Product } from "@/lib/api";

const CUSTOMER_COMMANDS = [
  "/start",
  "/products",
  "/stock SKU-1",
  "/order SKU-1 1",
  "/myorders",
  "/login",
];

const ADMIN_COMMANDS = ["/neworders", "/inventory", "/lowstock", "/daily", "/stats"];

export default function BotPage() {
  const [role, setRole] = useState<"customer" | "admin">("customer");
  const [command, setCommand] = useState("/products");
  const [transcript, setTranscript] = useState<
    Array<{ id: number; command: string; role: string; reply: string }>
  >([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadFeed = useCallback(async () => {
    try {
      const [notifRes, prodRes] = await Promise.all([
        api.listNotifications(),
        api.listProducts({ per_page: 50 }),
      ]);
      setNotifications(notifRes.data);
      setProducts(prodRes.data);
    } catch {
      // ignore initial feed load errors
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  async function runCommand(cmdText?: string) {
    const cmd = (cmdText ?? command).trim();
    if (!cmd) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.simulateBot({ command: cmd, role });
      setTranscript((prev) => [
        {
          id: Date.now(),
          command: cmd,
          role: res.role || role,
          reply: res.text || res.reply || "",
        },
        ...prev,
      ]);
      await loadFeed();
    } catch (err) {
      setError(parseApiError(err, "Bot simulation request failed"));
    } finally {
      setBusy(false);
    }
  }

  const lowStockCount = products.filter((p) => p.is_low_stock).length;

  return (
    <AppShell
      title="Bot & Alerts"
      subtitle="Interactive Telegram command simulator, /login one-time code generator, and notification feed"
      lowStockCount={lowStockCount}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 nd-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-medium text-[var(--text-display)]">
                Telegram Bot Command Runner
              </h2>
            </div>

            <PopoverSelect
              value={role}
              onChange={(v) => setRole(v as "customer" | "admin")}
              className="w-44"
              ariaLabel="Simulator Role"
              options={[
                { value: "customer", label: "Customer Role" },
                { value: "admin", label: "Admin Role" },
              ]}
            />
          </div>

          {error && (
            <div className="p-3 rounded-[10px] border border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
              Quick Commands
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(role === "admin" ? [...ADMIN_COMMANDS, ...CUSTOMER_COMMANDS] : CUSTOMER_COMMANDS).map(
                (cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => {
                      setCommand(cmd);
                      runCommand(cmd);
                    }}
                    className="h-9 px-3 rounded-full border border-[var(--border-visible)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-primary)] hover:border-[var(--text-display)]"
                  >
                    {cmd}
                  </button>
                )
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCommand();
            }}
            className="flex items-center gap-2"
          >
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="/products or /login or /order SKU-1 2"
              className="h-11 flex-1 px-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)] text-sm font-mono text-[var(--text-display)]"
            />
            <button
              type="submit"
              disabled={busy}
              className="nd-btn-primary h-11 px-4 gap-2 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{busy ? "Running..." : "Send"}</span>
            </button>
          </form>

          <div className="space-y-3 pt-2">
            {transcript.length === 0 ? (
              <div className="p-6 rounded-[12px] border border-dashed border-[var(--border-visible)] text-center text-xs font-mono text-[var(--text-secondary)]">
                Run any command above (including <span className="text-[var(--text-display)]">/login</span> to generate a 6-digit Web Sign-In code).
              </div>
            ) : (
              transcript.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                    <span>&gt; {item.command}</span>
                    <StatusBadge value={item.role} />
                  </div>
                  <pre className="whitespace-pre-wrap text-xs font-mono text-[var(--text-display)] leading-relaxed">
                    {item.reply}
                  </pre>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 nd-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-medium text-[var(--text-display)]">
              Notification Dispatch Feed
            </h2>
            <span className="text-[11px] font-mono text-[var(--text-secondary)]">
              {notifications.length} recent
            </span>
          </div>

          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs font-mono text-[var(--text-secondary)]">
                No notifications logged yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-secondary)]">
                      {n.channel} · {n.recipient || "broadcast"}
                    </span>
                    <StatusBadge value={n.status} />
                  </div>
                  <div className="text-sm font-medium text-[var(--text-display)]">
                    {n.subject}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {n.body.replace(/<\/?(?:b|code|i|strong|em)>/gi, "")}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
