import { connectMongo, Sponsorship } from "@updatenight/db";
import type { Metadata } from "next";
import { type SponsorshipRow, SponsorshipsList } from "./sponsorships-client";

export const metadata: Metadata = { title: "Admin - Sponsorships" };

interface RawSponsorship {
	_id: unknown;
	companyName?: unknown;
	endsAt?: Date;
	polarOrderId?: unknown;
	polarSubscriptionId?: unknown;
	slot?: unknown;
	startsAt?: Date;
	status?: unknown;
	websiteUrl?: unknown;
}

async function fetchSponsorships(): Promise<SponsorshipRow[]> {
	try {
		await connectMongo();
		const rawItems = (await Sponsorship.find({})
			.sort({ createdAt: -1 })
			.lean()) as RawSponsorship[];
		return rawItems.map((s) => ({
			_id: String(s._id),
			slot: (s.slot as string) ?? "",
			status: (s.status as string) ?? "pending",
			companyName: s.companyName as string | undefined,
			websiteUrl: s.websiteUrl as string | undefined,
			startsAt: s.startsAt?.toISOString(),
			endsAt: s.endsAt?.toISOString(),
			polarSubscriptionId: s.polarSubscriptionId as string | undefined,
			polarOrderId: s.polarOrderId as string | undefined,
		}));
	} catch {
		return [];
	}
}

export default async function AdminSponsorshipsPage() {
	const items = await fetchSponsorships();
	return <SponsorshipsList items={items} />;
}
