// Optional synthetic catalog for a disposable local evaluation deployment.
import { execFileSync } from "node:child_process";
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
  throw new Error("Local development deployment required.");
const subject = "synthetic-demo-lender";
const run = (fn, args) => {
  const text = execFileSync(
    "npx",
    [
      "convex",
      "run",
      fn,
      JSON.stringify(args),
      "--identity",
      JSON.stringify({ subject }),
    ],
    { encoding: "utf8" },
  );
  return text.trim() ? JSON.parse(text) : null;
};
const existing = run("tools:list", {});
for (const [name, category, condition, description] of [
  [
    "Orbital sander",
    "Power tools",
    "Good",
    "For smooth finishes. Sanding discs included.",
  ],
  [
    "Garden fork",
    "Garden",
    "Good",
    "A sturdy fork for turning soil and planting.",
  ],
  [
    "Pasta maker",
    "Kitchen",
    "Like new",
    "Hand-cranked machine with a tagliatelle attachment.",
  ],
  [
    "Weekend tent",
    "Camping",
    "Good",
    "Two-person tent, poles and groundsheet included.",
  ],
  ["Socket set", "Hand tools", "Good", "Metric sockets in a carry case."],
  [
    "Cordless drill",
    "Power tools",
    "Good",
    "Two batteries and a set of bits for your next shelf.",
  ],
]) {
  if (!existing.some((t) => t.owner === subject && t.name === name))
    run("tools:save", { name, category, condition, description });
}
console.log("Synthetic demo catalog ready.");
