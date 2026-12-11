"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@updatenight/ui/components/tooltip";
import { createQueryClient } from "@updatenight/ui/lib/query-client";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { CatalogCartProvider } from "@/src/components/catalog-cart-provider";
import { OfflineRuntime } from "@/src/components/offline/offline-runtime";
import { ThemeCookieSync } from "@/src/components/theme-cookie-sync";

// Offline first: the service worker answers the first request from its stored
// copy, retries wait until the connection is back.
const queryClient = createQueryClient({ offlineFirst: true });

export function Providers({
	children,
	offlineEnabled,
}: {
	children: ReactNode;
	/** False when the kill switch NEXT_PUBLIC_OFFLINE is "0". */
	offlineEnabled: boolean;
}) {
	return (
		<NuqsAdapter>
			<QueryClientProvider client={queryClient}>
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange
				>
					<ThemeCookieSync />
					<CatalogCartProvider>
						<TooltipProvider>{children}</TooltipProvider>
						<OfflineRuntime enabled={offlineEnabled} />
					</CatalogCartProvider>
				</ThemeProvider>
			</QueryClientProvider>
		</NuqsAdapter>
	);
}
