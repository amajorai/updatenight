import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { ScrapeClient } from "./scrape-client";

export const metadata: Metadata = { title: "Admin - Scrape" };

export default async function AdminScrapePage() {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	return <ScrapeClient />;
}
