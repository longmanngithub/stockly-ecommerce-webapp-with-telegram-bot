import crypto from "node:crypto";
import http from "node:http";
import type { Bot } from "grammy";
import { createHttpStocklyClient } from "./api.js";
import {
  CUSTOMER_MENU_COMMANDS,
  createStocklyBot,
} from "./bot.js";
import { handleBotCommand, isHttpsUrl } from "./commands.js";
import { stripHtml } from "./format.js";
import { subscribeRedisEvents } from "./pubsub.js";

const port = Number.parseInt(process.env.PORT || process.env.BOT_HTTP_PORT || "8090", 10);
const isServerless = Boolean(process.env.VERCEL || process.env.TELEGRAM_WEBHOOK_MODE === "true");
const forceLocalPolling = process.env.TELEGRAM_FORCE_POLLING === "true";

function resolveFrontendUrl(): string {
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "",
  ]
    .map((v) => (v || "").trim().replace(/\/$/, ""))
    .filter(Boolean);

  // On Vercel/serverless never accidentally emit an old ngrok or localhost link if another valid https domain exists
  if (isServerless) {
    const prodHttps = candidates.find(
      (u) => u.startsWith("https://") && !u.includes("ngrok")
    );
    if (prodHttps) return prodHttps;
  }

  return candidates[0] || "http://localhost:3000";
}

const frontendUrl = resolveFrontendUrl();
const envToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const envAdmins = (process.env.TELEGRAM_ADMIN_CHAT_IDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const integrationsUrl = (process.env.INTEGRATIONS_URL || "").trim().replace(/\/$/, "");
const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();
const redisUrl = (process.env.REDIS_URL || "").trim();
const redisHost = (process.env.REDIS_HOST || "redis").trim();
const redisPort = Number.parseInt(process.env.REDIS_PORT || "6379", 10);

const client = createHttpStocklyClient();

interface RuntimeTelegramConfig {
  token: string;
  adminChatIds: string[];
  botUsername: string;
  source: string;
}

async function fetchTelegramRuntimeConfig(): Promise<RuntimeTelegramConfig> {
  if (integrationsUrl !== "") {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch(`${integrationsUrl}/internal/v1/runtime/telegram`, {
        headers: {
          Accept: "application/json",
          ...(internalSecret ? { "X-Internal-Secret": internalSecret } : {}),
        },
        signal: ctrl.signal,
      });
      if (res.ok) {
        const body = (await res.json()) as {
          enabled?: boolean;
          source?: string;
          public_config?: Record<string, string>;
          secrets?: Record<string, string>;
        };
        const source = body.source || "env";
        if (source === "vault" && !body.enabled) {
          return {
            token: "",
            adminChatIds: [],
            botUsername: "",
            source: "vault_disabled",
          };
        }
        const vaultToken = (body.secrets?.bot_token || "").trim();
        const vaultAdmins = (body.public_config?.admin_chat_ids || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          token: vaultToken || envToken,
          adminChatIds: vaultAdmins.length > 0 ? vaultAdmins : envAdmins,
          botUsername: (body.public_config?.bot_username || "").trim().replace(/^@/, ""),
          source,
        };
      }
    } catch {
      // Fall back to env when Vault is starting up
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    token: envToken,
    adminChatIds: envAdmins,
    botUsername: "",
    source: "env",
  };
}

let activeBot: Bot | null = null;
let webhookBot: Bot | null = null;
let webhookBotToken = "";
let activeToken = "";
let activeConfigKey = "";
let activeAdminChatIds: string[] = envAdmins;
let reconcilePromise: Promise<void> | null = null;
let pendingReconcile = false;

async function applyTelegramRuntimeConfig(): Promise<void> {
  const cfg = await fetchTelegramRuntimeConfig();
  const nextKey = `${cfg.token}|${cfg.adminChatIds.join(",")}|${cfg.botUsername}`;
  activeAdminChatIds = cfg.adminChatIds;

  if (nextKey === activeConfigKey && (activeBot !== null || cfg.token === "")) {
    return;
  }

  if (activeBot) {
    try {
      await activeBot.stop();
    } catch (err) {
      console.warn("telegram-bot: error stopping previous runner during reload", err);
    }
    activeBot = null;
  }

  activeConfigKey = nextKey;
  activeToken = cfg.token;

  if (cfg.token === "") {
    console.log(`telegram-bot: polling inactive (source=${cfg.source}); simulator HTTP active`);
    return;
  }

  // Never hijack an active HTTPS production webhook by starting local getUpdates polling
  if (!forceLocalPolling) {
    try {
      const whRes = await fetch(`https://api.telegram.org/bot${cfg.token}/getWebhookInfo`, {
        signal: AbortSignal.timeout(4000),
      });
      if (whRes.ok) {
        const whJson = (await whRes.json()) as { ok?: boolean; result?: { url?: string } };
        const existingUrl = (whJson.result?.url || "").trim();
        if (existingUrl.startsWith("https://")) {
          console.log(
            `telegram-bot: webhook active at ${existingUrl}; skipping local polling (HTTP simulator & /webhook remain live)`
          );
          return;
        }
      }
    } catch {
      // Proceed if Telegram probe temporarily fails
    }
  }

  const nextBot = createStocklyBot(cfg.token, client, cfg.adminChatIds, resolveFrontendUrl());
  activeBot = nextBot;

  nextBot
    .start({
      onStart: async (me) => {
        console.log(`telegram-bot: polling live as @${me.username} (source=${cfg.source})`);
        try {
          await nextBot.api.setMyCommands(CUSTOMER_MENU_COMMANDS);
          if (isHttpsUrl(frontendUrl)) {
            const base = frontendUrl.replace(/\/$/, "");
            await nextBot.api.setChatMenuButton({
              menu_button: {
                type: "web_app",
                text: "Open Shop",
                web_app: { url: `${base}/` },
              },
            });
          }
        } catch (err) {
          console.warn("telegram-bot: failed setting global menu chrome", err);
        }
      },
    })
    .catch((err) => {
      if (activeBot === nextBot) {
        console.error("telegram-bot: polling stopped with error", err);
      }
    });
}

function scheduleReconcile(): void {
  if (reconcilePromise) {
    pendingReconcile = true;
    return;
  }
  reconcilePromise = (async () => {
    do {
      pendingReconcile = false;
      try {
        await applyTelegramRuntimeConfig();
      } catch (err) {
        console.warn("telegram-bot: failed reloading runtime config", err);
      }
    } while (pendingReconcile);
  })().finally(() => {
    reconcilePromise = null;
  });
}

// Initial Vault sync + instant Redis Pub/Sub hot-reload (local polling mode only; Vercel uses webhook + stateless /simulate)
if (!isServerless) {
  scheduleReconcile();
  subscribeRedisEvents({
    host: redisHost,
    port: redisPort,
    url: redisUrl || undefined,
    onEvent: (evt) => {
      if (evt.type === "integration.updated" && evt.provider === "telegram") {
        console.log("telegram-bot: detected integration.updated event — hot-reloading bot config");
        scheduleReconcile();
      }
    },
  });
  setInterval(() => scheduleReconcile(), 15_000);
}

async function getWebhookBot(overrideToken?: string): Promise<Bot | null> {
  const cfg = overrideToken
    ? { token: overrideToken.trim(), adminChatIds: activeAdminChatIds }
    : await fetchTelegramRuntimeConfig();
  const tok = cfg.token.trim();
  if (!tok) return null;
  if (webhookBot && webhookBotToken === tok) {
    return webhookBot;
  }
  const bot = createStocklyBot(tok, client, cfg.adminChatIds, resolveFrontendUrl());
  await bot.init();
  webhookBot = bot;
  webhookBotToken = tok;
  activeToken = tok;
  return bot;
}

const MAX_BODY_BYTES = 262_144;
const botRateBuckets = new Map<string, { count: number; windowStart: number }>();

function timingSafeSecretMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function allowBotRequest(req: http.IncomingMessage, bucket: string, limitPerMin: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (botRateBuckets.size > 2000) {
    botRateBuckets.clear();
  }
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0]?.trim();
  const ip = fwd || req.socket.remoteAddress || "unknown";
  const key = `${bucket}:${ip}`;
  let entry = botRateBuckets.get(key);
  if (!entry || now - entry.windowStart >= 60_000) {
    entry = { count: 1, windowStart: now };
    botRateBuckets.set(key, entry);
    return { allowed: true, retryAfterSec: 0 };
  }
  entry.count += 1;
  if (entry.count > limitPerMin) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + 60_000 - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

async function readBoundedJson(req: http.IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) {
      const err = new Error("Payload exceeds limit") as Error & { status?: number };
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8") || "{}";
  return JSON.parse(raw) as Record<string, unknown>;
}

// Local HTTP server for healthchecks, Telegram Webhook (`/webhook`), & Web UI Simulator (`/simulate`)
const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "GET" && (req.url === "/health" || req.url === "/healthz" || req.url === "/readyz")) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        status: req.url === "/readyz" ? "ready" : "ok",
        service: "bot-telegram",
        telegram_live: activeToken !== "",
        admin_configured: activeAdminChatIds.length > 0,
      })
    );
    return;
  }

  if (req.method === "POST" && req.url === "/webhook") {
    const providedSecret = String(req.headers["x-internal-secret"] || "").trim();
    if (internalSecret !== "" && !timingSafeSecretMatch(providedSecret, internalSecret)) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    const rate = allowBotRequest(req, "webhook", 240);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSec));
      res.writeHead(429);
      res.end(JSON.stringify({ error: "rate_limited" }));
      return;
    }
    try {
      const update = await readBoundedJson(req);
      const tokenHeader = String(req.headers["x-telegram-bot-token"] || "").trim();
      const bot = await getWebhookBot(tokenHeader || undefined);
      if (!bot) {
        res.writeHead(503);
        res.end(JSON.stringify({ error: "telegram_token_not_configured" }));
        return;
      }
      await bot.handleUpdate(update as unknown as Parameters<Bot["handleUpdate"]>[0]);
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
    } catch (err) {
      const status = (err as { status?: number })?.status === 413 ? 413 : 500;
      if (status === 500) {
        console.error("telegram-bot: webhook handleUpdate failed", err);
      }
      res.writeHead(status);
      res.end(JSON.stringify({ error: status === 413 ? "payload_too_large" : (err instanceof Error ? err.message : "webhook_error") }));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/simulate") {
    const providedSecret = String(req.headers["x-internal-secret"] || "").trim();
    if (internalSecret !== "" && !timingSafeSecretMatch(providedSecret, internalSecret)) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    const rate = allowBotRequest(req, "simulate", 60);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSec));
      res.writeHead(429);
      res.end(JSON.stringify({ error: "rate_limited" }));
      return;
    }
    try {
      const body = (await readBoundedJson(req)) as {
        command?: string;
        chat_id?: string;
        role?: "customer" | "admin";
        username?: string;
        first_name?: string;
      };
      const chatId = body.chat_id || (body.role === "admin" ? activeAdminChatIds[0] || "admin-demo" : "cust-demo");
      const isSimAdmin =
        body.role === "admin" &&
        (internalSecret === "" || timingSafeSecretMatch(providedSecret, internalSecret));

      const reply = await handleBotCommand(
        body.command || "/help",
        {
          chatId,
          username: body.username || (body.role === "admin" ? "stockly_admin" : "elena_vance"),
          firstName: body.first_name || (body.role === "admin" ? "Admin" : "Customer"),
          adminChatIds: isSimAdmin ? [chatId] : [],
          frontendUrl,
          mode: isSimAdmin ? "ops" : "shop",
        },
        client
      );
      res.writeHead(200);
      res.end(
        JSON.stringify({
          ...reply,
          plainText: reply.plainText || stripHtml(reply.text),
        })
      );
    } catch (err) {
      const status = (err as { status?: number })?.status === 413 ? 413 : 400;
      res.writeHead(status);
      res.end(JSON.stringify({ error: status === 413 ? "payload_too_large" : (err instanceof Error ? err.message : "invalid request") }));
    }
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, () => {
  console.log(`telegram-bot simulator listening on :${port}`);
});
