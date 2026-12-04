import net from "node:net";
import { describe, expect, it } from "vitest";
import { subscribeRedisEvents } from "./pubsub.js";

describe("subscribeRedisEvents RESP2 parser", () => {
  it("parses chunked RESP2 Pub/Sub frames and ignores non-JSON payloads", async () => {
    const received: Array<{ type?: string; provider?: string }> = [];

    const server = net.createServer((socket) => {
      socket.on("data", () => {
        const jsonPayload = JSON.stringify({ type: "integration.updated", provider: "telegram" });
        const frame =
          `*3\r\n$7\r\nmessage\r\n$14\r\nstockly:events\r\n$${Buffer.byteLength(jsonPayload)}\r\n${jsonPayload}\r\n`;
        // Send in two separate TCP chunks to verify buffer reassembly
        const mid = Math.floor(frame.length / 2);
        socket.write(frame.slice(0, mid));
        setTimeout(() => {
          socket.write(frame.slice(mid));
        }, 25);
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as net.AddressInfo;

    const unsubscribe = subscribeRedisEvents({
      host: "127.0.0.1",
      port: addr.port,
      onEvent: (evt) => received.push(evt),
    });

    await new Promise<void>((resolve) => {
      const deadline = Date.now() + 2000;
      const timer = setInterval(() => {
        if (received.length > 0 || Date.now() > deadline) {
          clearInterval(timer);
          resolve();
        }
      }, 20);
    });

    unsubscribe();
    await new Promise<void>((resolve) => server.close(() => resolve()));

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({ type: "integration.updated", provider: "telegram" });
  });
});
