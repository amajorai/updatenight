import type { Metadata } from "next";

import { getServerSession } from "@/src/lib/auth-server";
import { LibraryClient } from "./library-client";
import type { CollectionItem, SavedEntry } from "./types";

export const metadata: Metadata = {
	title: "Library — Update Night",
};

async function fetchLibraryData(userId: string): Promise<{
	saves: SavedEntry[];
	collections: CollectionItem[];
	isPro: boolean;
}> {
	try {
		const { connectMongo, Save, Collection, Subscription } = await import(
			"@updatenight/db"
		);
		await connectMongo();

		const [rawSaves, rawCollections, sub] = await Promise.all([
			Save.find({ userId }).populate("entryId").sort({ createdAt: -1 }).lean(),
			Collection.find({ userId }).sort({ createdAt: -1 }).lean(),
			Subscription.findOne({ userId }).lean(),
		]);

		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const saves = rawSaves as any[];
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const collections = rawCollections as any[];
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const subDoc = sub as any;
		const isPro = subDoc?.status === "active" && subDoc?.tier !== "free";

		return {
			saves: saves.map((s) => {
				const entry = s.entryId as {
					_id: { toString(): string };
					kind: string;
					slug: string;
					name: string;
					tagline: string;
					ogImage?: string;
					pricing: string;
					categories: string[];
					sponsored: boolean;
					featured: boolean;
				};
				return {
					_id: s._id.toString(),
					note: s.note,
					tags: s.tags ?? [],
					collectionIds: (s.collectionIds ?? []).map(
						(id: { toString(): string }) => id.toString()
					) as string[],
					createdAt: s.createdAt.toISOString(),
					entry: {
						_id: entry._id.toString(),
						kind: entry.kind,
						slug: entry.slug,
						name: entry.name,
						tagline: entry.tagline,
						ogImage: entry.ogImage,
						pricing: entry.pricing ?? "free",
						categories: entry.categories ?? [],
						sponsored: entry.sponsored ?? false,
						featured: entry.featured ?? false,
					},
				};
			}) as SavedEntry[],
			collections: collections.map((c) => ({
				_id: c._id.toString(),
				name: c.name as string,
			})) as CollectionItem[],
			isPro,
		};
	} catch {
		return { saves: [], collections: [], isPro: false };
	}
}

export default async function LibraryPage() {
	const session = await getServerSession();

	if (!session) {
		return (
			<LibraryClient
				authenticated={false}
				initialCollections={[]}
				isPro={false}
				saves={[]}
			/>
		);
	}

	const { saves, collections, isPro } = await fetchLibraryData(session.user.id);

	return (
		<LibraryClient
			authenticated={true}
			initialCollections={collections}
			isPro={isPro}
			saves={saves}
		/>
	);
}
