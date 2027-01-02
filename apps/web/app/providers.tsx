"use client";

import { TimeZoneProvider } from "@updatenight/ui/components/time-zone";
import { TooltipProvider } from "@updatenight/ui/components/tooltip";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { CatalogCartProvider } from "@/src/components/catalog-cart-provider";
import { OfflineRuntime } from "@/src/components/offline/offline-runtime";
import { PendingActionRunner } from "@/src/components/pending-action/pending-action-runner";
import { QueryProvider } from "@/src/components/query-provider";
import { ThemeCookieSync } from "@/src/components/theme-cookie-sync";
import { ClientErrorListener } from "@/src/components/trace/client-error-listener";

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
			<QueryProvider>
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
							{/* Finishes what was pressed before signing in. */}
							<PendingActionRunner />
						</CatalogCartProvider>
					</TimeZoneProvider>
				</ThemeProvider>
			</QueryProvider>
		</NuqsAdapter>
	);
}
