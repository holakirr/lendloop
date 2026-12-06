import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.loadEnvFile(".env.local");
if (
  !["anonymous", "local"].includes(
    (process.env.CONVEX_DEPLOYMENT ?? "").split(":")[0],
  )
)
  throw new Error(
    "Select an anonymous or local Convex deployment in .env.local; cloud targets are refused.",
  );

if (
  !/^http:\/\/(127\.0\.0\.1|localhost):/.test(
    process.env.NEXT_PUBLIC_CONVEX_URL ?? "",
  )
)
  throw new Error("Run only against a disposable local Convex deployment.");
const parse = (text) => (text.trim() ? JSON.parse(text) : null);
const run = (fn, args = {}, subject) =>
  parse(
    execFileSync(
      "npx",
      [
        "convex",
        "run",
        fn,
        JSON.stringify(args),
        ...(subject ? ["--identity", JSON.stringify({ subject })] : []),
      ],
      { encoding: "utf8" },
    ),
  );
const date = (offset) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const seal = (data) => {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = Buffer.from(JSON.stringify(data)).toString("base64");
  return {
    timestamp,
    payload,
    signature: createHmac("sha256", process.env.N8N_TO_CONVEX_SECRET)
      .update(timestamp + "." + payload)
      .digest("hex"),
  };
};
const site = process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
const post = async (path, data) => {
  const r = await fetch(site + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(seal(data)),
  });
  assert.equal(r.status, 200);
  return r.json();
};
// Await the real editor/webhook process after a cold Docker start.
let ready = false;
for (let i = 0; i < 60; i++) {
  try {
    const response = await fetch("http://127.0.0.1:5678/healthz/readiness");
    if (response.ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
assert.ok(ready, "n8n must be ready before creating the test event");
const toolId = run(
  "tools:save",
  {
    name: "Integration drill",
    category: "Power tools",
    condition: "Good",
    description: "Synthetic local integration fixture.",
  },
  "integration-lender",
);
const loanId = run(
  "loans:request",
  { toolId, start: date(0), end: date(1) },
  "integration-borrower",
);
let event;
for (let i = 0; i < 90; i++) {
  event = run("loans:list", {}, "integration-lender").find(
    (l) => l._id === loanId,
  ).activity[0];
  if (event.state === "delivered") break;
  await new Promise((r) => setTimeout(r, 1000));
}
assert.equal(event.state, "delivered", "Real n8n webhook must write back");
await post("/automation/complete", { eventId: event._id });
await post("/automation/complete", { eventId: event._id });
const recorded = JSON.parse(
  execFileSync(
    "npx",
    [
      "convex",
      "run",
      "--inline-query",
      `await ctx.db.query("notifications").withIndex("by_event", q => q.eq("eventId", ${JSON.stringify(event._id)})).collect()`,
    ],
    { encoding: "utf8" },
  ),
);
assert.equal(
  recorded.length,
  1,
  "Duplicate callbacks must retain one actual notification record",
);
run(
  "loans:transition",
  { id: loanId, status: "approved" },
  "integration-lender",
);
// Operator-only import creates a synthetic overdue fixture, without adding a test endpoint.
const dir = mkdtempSync(join(tmpdir(), "lendloop-check-"));
const file = join(dir, "loans.json");
writeFileSync(
  file,
  JSON.stringify([
    {
      toolId,
      owner: "integration-lender",
      borrower: "integration-overdue-borrower",
      start: date(-2),
      end: date(-1),
      status: "approved",
    },
  ]),
);
try {
  execFileSync(
    "npx",
    ["convex", "import", "--table", "loans", "--append", file],
    { stdio: "pipe" },
  );
} finally {
  rmSync(dir, { recursive: true });
}
const overdueId = run("loans:list", {}, "integration-lender").find(
  (l) => l.toolId === toolId && l.borrower === "integration-overdue-borrower",
)._id;
// CLI execution exercises the exact exported scheduled workflow, without waiting until 09:00 UTC.
execFileSync(
  "docker",
  [
    "compose",
    "--env-file",
    ".env.local",
    "exec",
    "-T",
    "-e",
    "N8N_RUNNERS_BROKER_PORT=5681",
    "n8n",
    "n8n",
    "execute",
    "--id=lendloop-overdue",
  ],
  { stdio: "pipe", timeout: 90000 },
);
const loans = run("loans:list", {}, "integration-lender");
const reminder = loans
  .find((l) => l._id === overdueId)
  .activity.find((e) => e.kind === "reminder");
assert.equal(reminder?.state, "delivered");
await post("/automation/overdue", {});
const current = run("loans:list", {}, "integration-lender").find(
  (l) => l._id === overdueId,
);
assert.equal(current.activity.filter((e) => e.kind === "reminder").length, 1);
const unsigned = await fetch(site + "/automation/overdue", {
  method: "POST",
  body: "{}",
});
assert.equal(unsigned.status, 401);
const bad = await fetch("http://127.0.0.1:5678/webhook/lendloop-events", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    timestamp: "0",
    payload: "e30=",
    signature: "0".repeat(64),
  }),
});
assert.ok(bad.status >= 400);
run(
  "loans:transition",
  { id: loanId, status: "returned" },
  "integration-borrower",
);
run(
  "loans:transition",
  { id: overdueId, status: "returned" },
  "integration-overdue-borrower",
);
run("tools:remove", { id: toolId }, "integration-lender");
console.log(
  "PASS: actual Convex → n8n → Convex, duplicate callbacks, daily overdue workflow, daily deduplication, unsigned HTTP and invalid n8n signature.",
);
