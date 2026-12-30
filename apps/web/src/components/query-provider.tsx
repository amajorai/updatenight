"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@updatenight/ui/lib/query-client";
import { type ReactNode, useState } from "react";

/**
 * The React Query client of one page. It is made while the page renders, not
 * once for the file: the server keeps a file for all its requests, so one
 * client there would draw the answers of an earlier request into this page.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
	// Offline first: the service worker answers the first request from its
	// stored copy, retries wait until the connection is back.
	const [queryClient] = useState(() =>
		createQueryClient({ offlineFirst: true })
	);
	return (
		<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
	);
}
