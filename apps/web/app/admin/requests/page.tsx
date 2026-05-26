import { Brand, connectMongo, ToolRequest } from "@updatenight/db";
import type { Metadata } from "next";
import type { RequestRow } from "./requests-list";
import { RequestsList } from "./requests-list";

export const metadata: Metadata = { title: "Admin - Requests" };

interface RawDoc {
	_id: { toString(): string };
	createdAt: Date;
	note?: string;
	ogDescription?: string;
	ogImage?: string;
	ogTitle?: string;
	orgId?: string;
	status?: string;
	url: string;
	userId?: string;
}

async function fetchToolRequests(): Promise<RequestRow[]> {
	await connectMongo();
	const items = (await ToolRequest.find({})
		.sort({ createdAt: -1 })
		.lean()) as unknown as RawDoc[];

	const orgIds = [
		...new Set(items.map((r) => r.orgId).filter(Boolean)),
	] as string[];
	const brands = orgIds.length
		? ((await Brand.find({ orgId: { $in: orgIds } }).lean()) as Array<{
				orgId: string;
				name: string;
			}>)
		: [];
	const orgBrandMap = new Map(brands.map((b) => [b.orgId, b.name]));

	return items.map((r) => ({
		_id: r._id.toString(),
		url: r.url,
		ogTitle: r.ogTitle,
		ogDescription: r.ogDescription,
		ogImage: r.ogImage,
		userId: r.userId,
		note: r.note,
		status: r.status ?? "pending",
		createdAt: r.createdAt.toISOString(),
		orgId: r.orgId,
		publisherName: r.orgId
			? (orgBrandMap.get(r.orgId) ?? r.orgId.slice(0, 8))
			: undefined,
	}));
}

export default async function AdminRequestsPage() {
	const items = await fetchToolRequests();
	return <RequestsList initialItems={items} />;
}
