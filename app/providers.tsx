"use client";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
const client = process.env.NEXT_PUBLIC_CONVEX_URL
  ? new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL)
  : null;
export const authConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export function Providers({ children }: { children: React.ReactNode }) {
  if (!client) return children;
  if (!authConfigured)
    return <ConvexProvider client={client}>{children}</ConvexProvider>;
  return (
    <ClerkProvider>
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
