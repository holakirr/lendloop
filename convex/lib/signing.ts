// A base64 payload makes the signed bytes independent of JSON serializers.
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
async function key(secret: string) {
  if (secret.length < 32)
    throw new Error("Integration secret must have at least 32 characters.");
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function seal(data: unknown, secret: string, now = Date.now()) {
  const payload = btoa(
    String.fromCharCode(...encoder.encode(JSON.stringify(data))),
  );
  const timestamp = Math.floor(now / 1000).toString();
  const signature = hex(
    await crypto.subtle.sign(
      "HMAC",
      await key(secret),
      encoder.encode(`${timestamp}.${payload}`),
    ),
  );
  return { timestamp, payload, signature };
}
export async function open(
  envelope: unknown,
  secret: string,
  now = Date.now(),
): Promise<unknown> {
  if (!envelope || typeof envelope !== "object")
    throw new Error("Invalid envelope");
  const { timestamp, payload, signature } = envelope as Record<string, unknown>;
  if (
    typeof timestamp !== "string" ||
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300 ||
    typeof payload !== "string" ||
    payload.length > 500000 ||
    typeof signature !== "string" ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    throw new Error("Invalid or expired signature");
  const bytes = Uint8Array.from(signature.match(/../g)!, (x) =>
    parseInt(x, 16),
  );
  if (
    !(await crypto.subtle.verify(
      "HMAC",
      await key(secret),
      bytes,
      encoder.encode(`${timestamp}.${payload}`),
    ))
  )
    throw new Error("Invalid signature");
  return JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)),
    ),
  );
}
