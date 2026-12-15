"use client";

import "@futrob/ui/styles/media.stylex";
import "@futrob/ui/styles/tokens.stylex";
import { useState, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { AppToastProvider } from "@/shared/presentation/app-toast-provider.tsx";
import { createAppQueryClient } from "./create-query-client.ts";
import { useForgetIdentityFromOtherTabs } from "./identity-change.ts";
import { QueryPersistenceContext, useQueryPersistence } from "./persistence/persisted-queries.tsx";

if (import.meta.env.DEV) {
  // HMR only. First paint uses the /virtual:stylex.css link in __root.tsx.
  void import("virtual:stylex:runtime");
}

export function AppProviders({
  children,
  queryClient: providedQueryClient,
}: Readonly<{ children: ReactNode; queryClient?: QueryClient }>) {
  const [fallbackQueryClient] = useState(() => providedQueryClient ?? createAppQueryClient());
  const queryClient = providedQueryClient ?? fallbackQueryClient;
  useForgetIdentityFromOtherTabs(queryClient);
  const persistence = useQueryPersistence(queryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <QueryPersistenceContext value={persistence}>
        <AppToastProvider>{children}</AppToastProvider>
      </QueryPersistenceContext>
    </QueryClientProvider>
  );
}
