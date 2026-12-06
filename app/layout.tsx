import type { Metadata } from "next";
import { Providers } from "./providers";
import "./globals.css";
export const metadata: Metadata = {
  title: "LendLoop · A little closer, a little greener",
  description:
    "Borrow what you need. Lend what you don’t. A neighborhood tool library.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          {process.env.NEXT_PUBLIC_DEMO_MODE === "true" && (
            <aside className="demo-banner">
              Portfolio demo · Fictional tool listings · Use synthetic
              information. Notifications are logged mocks.
            </aside>
          )}
          {children}
        </Providers>
      </body>
    </html>
  );
}
