"use client";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
const client = process.env.NEXT_PUBLIC_CONVEX_URL
  ? new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL)
  : null;
export const authConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export function Providers({ children }: { children: React.ReactNode }) {
  const content = client ? (
    authConfigured ? (
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    ) : (
      <ConvexProvider client={client}>{children}</ConvexProvider>
    )
  ) : (
    children
  );
  return authConfigured ? <ClerkProvider>{content}</ClerkProvider> : content;
}
