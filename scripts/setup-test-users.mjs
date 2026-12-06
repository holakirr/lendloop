// Creates synthetic users in a disposable Clerk development instance only.
import { writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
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

if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("Development Clerk instance required");
const result = {};
for (const role of ["lender", "borrower", "admin"]) {
  const email = `lendloop-${role}-${randomBytes(5).toString("hex")}+clerk_test@example.com`;
  const password = randomBytes(18).toString("hex");
  const response = await fetch("https://api.clerk.com/v1/users", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email_address: [email],
      password,
      skip_password_checks: true,
    }),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(`Create test user failed: ${response.status}`);
  result[role] = { email, password, id: data.id };
}
writeFileSync(
  ".env.test.local",
  Object.entries(result)
    .flatMap(([r, u]) =>
      Object.entries(u).map(
        ([k, v]) => `TEST_${r.toUpperCase()}_${k.toUpperCase()}=${v}`,
      ),
    )
    .join("\n") + "\n",
  { mode: 0o600 },
);
execFileSync(
  "npx",
  ["convex", "env", "set", "ADMIN_SUBJECTS", result.admin.id],
  { stdio: "pipe" },
);
console.log(
  "Three synthetic development users created; admin configured. Credentials are in ignored .env.test.local.",
);
