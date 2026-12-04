import net from "node:net";
import tls from "node:tls";

/**
 * Minimal zero-dependency RESP2 Redis Pub/Sub listener that triggers
 * callbacks whenever an integration credential event is published on `stockly:events`.
 */
export function subscribeRedisEvents(
  options: {
    host: string;
    port: number;
    url?: string;
    password?: string;
    channel?: string;
    onEvent: (event: { type?: string; provider?: string; [key: string]: unknown }) => void;
    onError?: (err: Error) => void;
  }
): () => void {
  const channel = options.channel || "stockly:events";
  let targetHost = options.host;
  let targetPort = options.port;
  let useTls = false;
  let username = "";
  let password = options.password || "";
  if (options.url) {
    try {
      const parsed = new URL(options.url);
      targetHost = parsed.hostname || targetHost;
      targetPort = parsed.port ? Number.parseInt(parsed.port, 10) : 6379;
      useTls = parsed.protocol === "rediss:";
      username = decodeURIComponent(parsed.username || "");
      password = decodeURIComponent(parsed.password || "");
    } catch {
      // ignore invalid URL, use host/port
    }
  }
  let closed = false;
  let socket: net.Socket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let buf = "";

  const encodeCmd = (args: string[]) =>
    `*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(a)}\r\n${a}\r\n`).join("");

  const connect = () => {
    if (closed) return;
    buf = "";
    const sock = useTls
      ? tls.connect({ host: targetHost, port: targetPort, servername: targetHost })
      : net.createConnection({ host: targetHost, port: targetPort });
    socket = sock;

    sock.on(useTls ? "secureConnect" : "connect", () => {
      if (password) {
        sock.write(
          username && username !== "default"
            ? encodeCmd(["AUTH", username, password])
            : encodeCmd(["AUTH", password])
        );
      }
      sock.write(encodeCmd(["SUBSCRIBE", channel]));
    });

    sock.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      // Parse complete RESP2 lines / frames looking for JSON payloads emitted on the channel
      while (buf.length > 0) {
        if (!buf.startsWith("*")) {
          const nextNl = buf.indexOf("\r\n");
          if (nextNl < 0) break;
          buf = buf.slice(nextNl + 2);
          continue;
        }
        const parsed = tryParseRespArray(buf);
        if (!parsed) break;
        buf = buf.slice(parsed.consumed);
        const [kind, ch, payload] = parsed.items;
        if (kind === "message" && ch === channel && typeof payload === "string") {
          try {
            const obj = JSON.parse(payload) as { type?: string; provider?: string };
            options.onEvent(obj);
          } catch {
            // ignore non-JSON message
          }
        }
      }
    });

    sock.on("error", (err) => {
      options.onError?.(err);
    });

    sock.on("close", () => {
      socket = null;
      if (!closed) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    });
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (socket) {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      socket = null;
    }
  };
}

function tryParseRespArray(input: string): { items: Array<string | null>; consumed: number } | null {
  const firstCr = input.indexOf("\r\n");
  if (firstCr < 0) return null;
  if (!input.startsWith("*")) return null;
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
