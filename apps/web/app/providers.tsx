"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@updatenight/ui/components/tooltip";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { CatalogCartProvider } from "@/src/components/catalog-cart-provider";
import { queryClient } from "@/src/lib/query-client";

export function Providers({ children }: { children: ReactNode }) {
	return (
		<NuqsAdapter>
			<QueryClientProvider client={queryClient}>
				<ThemeProvider
					attribute="class"
					defaultTheme="dark"
					disableTransitionOnChange
				>
					<CatalogCartProvider>
						<TooltipProvider>{children}</TooltipProvider>
					</CatalogCartProvider>
				</ThemeProvider>
			</QueryClientProvider>
		</NuqsAdapter>
	);
}
