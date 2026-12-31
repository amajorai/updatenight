import {
	dehydrate,
	HydrationBoundary,
	QueryClient,
} from "@tanstack/react-query";
import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAutoScrapeStatus } from "./actions";
import { ScrapeClient } from "./scrape-client";

export const metadata: Metadata = { title: "Admin - Scrape" };

export default async function AdminScrapePage() {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	// The automatic scrape is the first thing on the page: read here, it does
	// not push the rest down once it arrives. The key is that of
	// AutoScrapeSection, which reads it itself when this fails.
	const queries = new QueryClient();
	await queries.prefetchQuery({
		queryFn: fetchAutoScrapeStatus,
		queryKey: ["admin", "auto-scrape"],
		retry: false,
	});
	return (
		<HydrationBoundary state={dehydrate(queries)}>
			<ScrapeClient />
		</HydrationBoundary>
	);
}
