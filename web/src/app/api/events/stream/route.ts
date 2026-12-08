import net from "node:net";
import tls from "node:tls";
import { NextRequest, NextResponse } from "next/server";
import { invalidateIntegrationCache } from "@/lib/integrations";
import { getServerSession, isStaffSessionUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StocklyEventPayload {
  type?: string;
  provider?: string;
  order_name?: string;
  partner_id?: number | null;
  status?: string;
  paid?: boolean;
  ts?: string;
  [key: string]: unknown;
}

function tryParseRespArray(input: string): { items: Array<string | null>; consumed: number } | null {
  const firstCr = input.indexOf("\r\n");
  if (firstCr < 0 || !input.startsWith("*")) return null;
  const count = Number.parseInt(input.slice(1, firstCr), 10);
  if (Number.isNaN(count) || count < 0) return null;

  let offset = firstCr + 2;
  const items: Array<string | null> = [];

  for (let i = 0; i < count; i += 1) {
    if (offset >= input.length) return null;
    const prefix = input[offset];
    const lineEnd = input.indexOf("\r\n", offset);
    if (lineEnd < 0) return null;

    if (prefix === ":") {
      items.push(input.slice(offset + 1, lineEnd));
      offset = lineEnd + 2;
    } else if (prefix === "$") {
      const len = Number.parseInt(input.slice(offset + 1, lineEnd), 10);
      if (Number.isNaN(len)) return null;
      if (len === -1) {
        items.push(null);
        offset = lineEnd + 2;
      } else {
        const start = lineEnd + 2;
        const end = start + len;
        if (input.length < end + 2) return null;
        items.push(input.slice(start, end));
        offset = end + 2;
      }
    } else {
      items.push(input.slice(offset + 1, lineEnd));
      offset = lineEnd + 2;
    }
  }

  return { items, consumed: offset };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const isStaff = isStaffSessionUser(session.user);
  const viewerPartnerId = session.user.partner_id ?? null;
  const redisUrl = (process.env.REDIS_URL || "").trim();
  let redisHost = (process.env.REDIS_HOST || "redis").trim();
  let redisPort = Number.parseInt(process.env.REDIS_PORT || "6379", 10);
  let redisUseTls = false;
  let redisUser = "";
  let redisPassword = (process.env.REDIS_PASSWORD || "").trim();
  if (redisUrl) {
    try {
      const parsed = new URL(redisUrl);
      redisHost = parsed.hostname || redisHost;
      redisPort = parsed.port ? Number.parseInt(parsed.port, 10) : 6379;
      redisUseTls = parsed.protocol === "rediss:";
      redisUser = decodeURIComponent(parsed.username || "");
      redisPassword = decodeURIComponent(parsed.password || "");
    } catch {
      // fall back to host/port env
    }
  }
  const channel = "stockly:events";
  const encoder = new TextEncoder();

  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let sock: net.Socket | null = null;
      let buf = "";
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

      const sendChunk = (raw: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(raw));
        } catch {
          teardown();
        }
      };

      const canReceiveEvent = (evt: StocklyEventPayload): boolean => {
        const eventType = String(evt.type || "");
        if (!eventType) return false;
        if (eventType === "integration.updated" || eventType.startsWith("crm.")) {
          return isStaff;
        }
        if (isStaff) {
          return true;
        }
        if (viewerPartnerId === null || evt.partner_id == null) {
          return false;
        }
        return Number(evt.partner_id) === Number(viewerPartnerId);
      };

      const connectRedis = () => {
        if (closed) return;
        buf = "";
        const socket = redisUseTls
          ? tls.connect({ host: redisHost, port: redisPort, servername: redisHost })
          : net.createConnection({ host: redisHost, port: redisPort });
        sock = socket;

        const onReady = () => {
          const encodeCmd = (args: string[]) =>
            `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join("");
          if (redisPassword) {
            const authCmd =
              redisUser && redisUser !== "default"
                ? encodeCmd(["AUTH", redisUser, redisPassword])
                : encodeCmd(["AUTH", redisPassword]);
            socket.write(authCmd);
          }
          socket.write(encodeCmd(["SUBSCRIBE", channel]));
        };
        socket.on(redisUseTls ? "secureConnect" : "connect", onReady);

        socket.on("data", (chunk: Buffer) => {
          buf += chunk.toString("utf8");
          while (buf.length > 0 && !closed) {
            if (!buf.startsWith("*")) {
              const nl = buf.indexOf("\r\n");
              if (nl < 0) break;
              buf = buf.slice(nl + 2);
              continue;
            }
            const parsed = tryParseRespArray(buf);
            if (!parsed) break;
            buf = buf.slice(parsed.consumed);
            const [kind, ch, payload] = parsed.items;
            if (kind === "message" && ch === channel && typeof payload === "string") {
              try {
                const evt = JSON.parse(payload) as StocklyEventPayload;
                if (evt.type === "integration.updated" && evt.provider) {
                  invalidateIntegrationCache(String(evt.provider));
                }
                if (canReceiveEvent(evt)) {
                  sendChunk(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
                }
              } catch {
                // Ignore malformed event JSON
              }
            }
          }
        });

        socket.on("error", () => {
          // Will trigger reconnect on close
        });

        socket.on("close", () => {
          sock = null;
          if (!closed) {
            reconnectTimer = setTimeout(connectRedis, 3000);
          }
        });
      };

      const teardown = () => {
        if (closed) return;
        closed = true;
        if (pingTimer) clearInterval(pingTimer);
        if (reconnectTimer) clearTimeout(reconnectTimer);
        if (sock) {
          try {
            sock.destroy();
          } catch {
            // ignore
          }
          sock = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      cleanupFn = teardown;
      req.signal.addEventListener("abort", teardown, { once: true });

      sendChunk(`event: connected\ndata: ${JSON.stringify({ ok: true, scope: isStaff ? "staff" : "customer" })}\n\n`);
      connectRedis();
      pingTimer = setInterval(() => {
        sendChunk(`: ping ${Date.now()}\n\n`);
      }, 20_000);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
