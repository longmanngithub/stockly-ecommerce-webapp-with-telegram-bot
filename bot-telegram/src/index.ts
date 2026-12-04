import http from "node:http";
import { createHttpStocklyClient } from "./api.js";
import {
  CUSTOMER_MENU_COMMANDS,
  createStocklyBot,
} from "./bot.js";
import { handleBotCommand, isHttpsUrl } from "./commands.js";
import { stripHtml } from "./format.js";

const port = Number.parseInt(process.env.BOT_HTTP_PORT || "8090", 10);
const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:3000").trim();
const adminChatIds = (process.env.TELEGRAM_ADMIN_CHAT_IDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const client = createHttpStocklyClient();

// Start live Telegram long-polling when TELEGRAM_BOT_TOKEN is configured.
if (token !== "") {
  const bot = createStocklyBot(token, client, adminChatIds, frontendUrl);
  bot.start({
    onStart: async (me) => {
      console.log(`telegram-bot: polling live as @${me.username}`);
      try {
        await bot.api.setMyCommands(CUSTOMER_MENU_COMMANDS);
        if (isHttpsUrl(frontendUrl)) {
          const base = frontendUrl.replace(/\/$/, "");
          await bot.api.setChatMenuButton({
            menu_button: {
              type: "web_app",
              text: "Open Shop",
              web_app: { url: `${base}/shop` },
            },
          });
        }
      } catch (err) {
        console.warn("telegram-bot: failed setting global menu chrome", err);
      }
    },
  });
} else {
  console.log("telegram-bot: TELEGRAM_BOT_TOKEN not set; running local simulator HTTP server only");
}

// Local HTTP server for healthchecks & Web UI Bot Command Simulator (`/simulate`)
const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && (req.url === "/health" || req.url === "/healthz" || req.url === "/readyz")) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        status: req.url === "/readyz" ? "ready" : "ok",
        service: "bot-telegram",
        telegram_live: token !== "",
        admin_configured: adminChatIds.length > 0,
      })
    );
    return;
  }

  if (req.method === "POST" && req.url === "/simulate") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
        command?: string;
        chat_id?: string;
        role?: "customer" | "admin";
        username?: string;
      };
      const chatId = body.chat_id || (body.role === "admin" ? adminChatIds[0] || "admin-demo" : "cust-demo");
      const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || "").trim();
      const providedSecret = String(req.headers["x-internal-secret"] || "");
      const allowAdminElevation =
        body.role === "admin" &&
        (internalSecret === "" || providedSecret === internalSecret);
      const effectiveAdmins = allowAdminElevation ? [...adminChatIds, chatId] : adminChatIds;

      const reply = await handleBotCommand(
        body.command || "/help",
        {
          chatId,
          username: body.username || (body.role === "admin" ? "stockly_admin" : "elena_vance"),
          firstName: body.role === "admin" ? "Admin" : "Customer",
          adminChatIds: effectiveAdmins,
          frontendUrl,
          mode: body.role === "admin" ? "ops" : "shop",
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
      res.writeHead(400);
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : "invalid request" }));
    }
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, () => {
  console.log(`telegram-bot simulator listening on :${port}`);
});
