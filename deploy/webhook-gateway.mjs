import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
export function validEnvelope(e, secret, now = Date.now()) {
  if (
    !e ||
    typeof e.timestamp !== "string" ||
    !/^\d{10}$/.test(e.timestamp) ||
    Math.abs(now / 1000 - Number(e.timestamp)) > 300 ||
    typeof e.payload !== "string" ||
    e.payload.length > 16000 ||
    typeof e.signature !== "string" ||
    !/^[a-f0-9]{64}$/.test(e.signature)
  )
    return false;
  const expected = createHmac("sha256", secret)
    .update(e.timestamp + "." + e.payload)
    .digest();
  return timingSafeEqual(expected, Buffer.from(e.signature, "hex"));
}
export function gateway({
  secret,
  upstream = "http://n8n:5678/webhook/lendloop-events",
  forward = fetch,
}) {
  if (!secret || secret.length < 32)
    throw new Error("Integration secret is not configured");
  let active = 0;
  const server = createServer(async (req, res) => {
    const reply = (status, text) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify({ message: text }));
    };
    if (req.method !== "POST" || req.url !== "/lendloop-webhook") {
      req.resume();
      reply(404, "Not found");
      return;
    }
    if (active >= 4) {
      req.resume();
      reply(503, "Busy");
      return;
    }
    active++;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) {
          reply(413, "Too large");
          req.resume();
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString("utf8");
      let envelope;
      try {
        envelope = JSON.parse(body);
      } catch {
        reply(401, "Unauthorized");
        return;
      }
      if (!validEnvelope(envelope, secret)) {
        reply(401, "Unauthorized");
        return;
      }
      const response = await forward(upstream, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(18000),
      });
      reply(
        response.ok ? 200 : 502,
        response.ok ? "Accepted" : "Delivery failed",
      );
    } catch {
      if (!res.headersSent) reply(502, "Delivery failed");
    } finally {
      active--;
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  server.timeout = 25000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  gateway({ secret: process.env.CONVEX_TO_N8N_SECRET }).listen(8080, "0.0.0.0");
