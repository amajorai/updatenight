"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { TimeZoneProvider } from "@updatenight/ui/components/time-zone";
import { TooltipProvider } from "@updatenight/ui/components/tooltip";
import { createQueryClient } from "@updatenight/ui/lib/query-client";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { CatalogCartProvider } from "@/src/components/catalog-cart-provider";
import { OfflineRuntime } from "@/src/components/offline/offline-runtime";
import { ThemeCookieSync } from "@/src/components/theme-cookie-sync";
import { ClientErrorListener } from "@/src/components/trace/client-error-listener";

// Offline first: the service worker answers the first request from its stored
// copy, retries wait until the connection is back.
const queryClient = createQueryClient({ offlineFirst: true });

export function Providers({
	children,
	offlineEnabled,
	timeZoneSetting,
}: {
	children: ReactNode;
	/** False when the kill switch NEXT_PUBLIC_OFFLINE is "0". */
	offlineEnabled: boolean;
	/** The time zone cookie of this request, "" on a first visit. */
	timeZoneSetting: string;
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
					{/* Errors no error screen caught go to the API's log too. */}
					<ClientErrorListener />
					<TimeZoneProvider initial={timeZoneSetting}>
						<CatalogCartProvider>
							<TooltipProvider>{children}</TooltipProvider>
							<OfflineRuntime enabled={offlineEnabled} />
						</CatalogCartProvider>
					</TimeZoneProvider>
				</ThemeProvider>
			</QueryClientProvider>
		</NuqsAdapter>
	);
}
