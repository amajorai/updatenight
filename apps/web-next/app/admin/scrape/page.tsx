import type { Metadata } from "next";
import { ScrapeClient } from "./scrape-client";

export const metadata: Metadata = { title: "Admin - Scrape" };

export default function AdminScrapePage() {
	return <ScrapeClient />;
}
