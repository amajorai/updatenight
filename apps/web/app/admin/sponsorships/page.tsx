import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { type SponsorshipRow, SponsorshipsList } from "./sponsorships-client";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

async function fetchSponsorships(): Promise<SponsorshipRow[]> {
	try {
		return await serverFetch<SponsorshipRow[]>("/api/admin/sponsorships");
	} catch {
		return [];
	}
}

export default async function AdminSponsorshipsPage() {
	const items = await fetchSponsorships();
	return <SponsorshipsList items={items} />;
}
