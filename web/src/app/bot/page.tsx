"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Send, Terminal } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api, parseApiError, type NotificationItem, type Product } from "@/lib/api";

const CUSTOMER_COMMANDS = [
  "/start",
  "/products",
  "/search",
  "/inquiry",
  "/stock SKU-1",
  "/order SKU-1 1",
  "/myorders",
  "/account",
  "/login",
];

const ADMIN_COMMANDS = [
  "/admin",
  "/neworders",
  "/inventory",
  "/lowstock",
  "/suppliers",
  "/replenish",
  "/daily",
  "/stats",
  "/mode shop",
];

export default function BotPage() {
  const [role, setRole] = useState<"customer" | "admin">("customer");
  const [command, setCommand] = useState("/products");
  const [transcript, setTranscript] = useState<
    Array<{ id: number; command: string; role: string; reply: string }>
  >([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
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
      // silent
    } finally {
      setLoadingFeed(false);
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
          reply: res.plainText || res.text || res.reply || "",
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
      subtitle="Interactive Telegram command runner, /login sign-in code generator, and notification dispatch feed"
      lowStockCount={lowStockCount}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-medium text-[var(--text-display)]">
                Telegram Command Runner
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
            <div className="py-2 border-b border-[var(--accent)] text-xs font-mono text-[var(--accent)]">
              [ERROR: {error}]
            </div>
          )}

          <div className="space-y-2">
            <div className="label-tech">Quick Commands</div>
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
                    className="h-9 px-3 rounded-full border border-[var(--border-visible)] text-xs font-mono text-[var(--text-primary)] hover:border-[var(--text-display)]"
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
              placeholder="/products or /login or /replenish"
              className="h-11 flex-1 px-4 rounded-full border border-[var(--border-visible)] bg-transparent text-sm font-mono text-[var(--text-display)]"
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

          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {transcript.length === 0 ? (
              <EmptyState
                compact
                icon={Terminal}
                title="No command transcript yet"
                description="Run any Telegram bot command above (try /products, /stock SKU-1, /login, or /replenish)."
              />
            ) : (
              transcript.map((item) => (
                <div key={item.id} className="py-4 space-y-2">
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

        <section className="lg:col-span-5 nd-section lg:border-t-0 lg:pt-0 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
            <h2 className="text-base font-medium text-[var(--text-display)]">
              Notification Dispatch Feed
            </h2>
            <span className="label-tech">{notifications.length} recent</span>
          </div>

          <SkeletonProvider loading={loadingFeed && notifications.length === 0}>
            <SkeletonBox className="divide-y divide-[var(--border)] max-h-[600px] overflow-y-auto pr-1">
              {!loadingFeed && notifications.length === 0 ? (
                <EmptyState
                  title="No Notifications Logged"
                  description="Email and Telegram delivery logs will appear here as orders and alerts are dispatched."
                  className="py-8"
                />
              ) : (
                (loadingFeed && notifications.length === 0
                  ? [1, 2, 3].map((id) => ({
                      id,
                      channel: "telegram",
                      recipient: "ops-channel",
                      status: "sent",
                      subject: "Order confirmation dispatched",
                      body: "Placeholder delivery notification message preview line.",
                    }))
                  : notifications
                ).map((n) => (
                  <div key={n.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="label-tech">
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
            </SkeletonBox>
          </SkeletonProvider>
        </section>
      </div>
    </AppShell>
  );
}
