import { IconCheck, IconWorld } from "@tabler/icons-react";
import { getSession } from "@updatenight/auth";
import { Brand, connectMongo, Entry } from "@updatenight/db";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PublisherDashboard } from "./publisher-dashboard";

const PROTOCOL_RE = /^https?:\/\//;

interface Props {
	params: Promise<{ slug: string }>;
}

const fetchPublisher = cache(async function fetchPublisher(slug: string) {
	await connectMongo();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const rawBrand = (await Brand.findOne({ slug }).lean()) as any;
	if (!rawBrand) {
		return null;
	}
	const entries = await Entry.find({
		brandId: rawBrand._id,
		status: "published",
	})
		.sort({ publishedAt: -1 })
		.lean();
	return {
		publisher: {
			_id: rawBrand._id.toString(),
			name: rawBrand.name as string,
			slug: rawBrand.slug as string,
			logo: rawBrand.logo as string | undefined,
			website: rawBrand.website as string | undefined,
			description: rawBrand.description as string | undefined,
			verified: rawBrand.verified as boolean,
			orgId: rawBrand.orgId as string | undefined,
		},
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		entries: (entries as any[]).map((e) => ({
			_id: e._id.toString(),
			kind: e.kind,
			slug: e.slug,
			name: e.name,
			tagline: e.tagline,
			pricing: e.pricing,
			categories: e.categories,
			ogImage: e.ogImage,
			screenshots: e.screenshots ?? [],
			sponsored: e.sponsored,
			featured: e.featured,
		})),
	};
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { slug } = await params;
	const data = await fetchPublisher(slug);
	if (!data) {
		return {};
	}
	return {
		title: `${data.publisher.name} — Update Night`,
		description: `Tools and projects by ${data.publisher.name}`,
	};
}

async function checkIsMember(orgId: string): Promise<boolean> {
	try {
		const requestHeaders = await headers();
		const session = await getSession(
			new Request("http://localhost", { headers: requestHeaders })
		);
		if (!session?.user) {
			return false;
		}
		const { auth } = await import("@updatenight/auth");
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped
		const orgs = (await (auth.api as any).listOrganizations({
			headers: requestHeaders,
		})) as { id: string }[];
		return orgs.some((o) => o.id === orgId);
	} catch {
		return false;
	}
}

export default async function PublisherPage({ params }: Props) {
	const { slug } = await params;
	const data = await fetchPublisher(slug);
	if (!data) {
		notFound();
	}

	const { publisher, entries } = data;
	const isClaimed = !!publisher.orgId;
	const isMember = publisher.orgId
		? await checkIsMember(publisher.orgId)
		: false;

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<div className="mb-8 flex items-start justify-between gap-4">
				<div className="flex items-start gap-4">
					{publisher.logo ? (
						<Image
							alt={publisher.name}
							className="size-16 rounded-xl object-cover"
							height={64}
							src={publisher.logo}
							width={64}
						/>
					) : (
						<div className="flex size-16 items-center justify-center rounded-xl bg-foreground/10 font-bold text-2xl text-foreground/30">
							{publisher.name[0]}
						</div>
					)}
					<div className="flex-1">
						<div className="flex items-center gap-2">
							<h1 className="font-semibold text-2xl text-foreground">
								{publisher.name}
							</h1>
							{publisher.verified && (
								<span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary text-xs">
									<IconCheck className="size-3" />
									Verified
								</span>
							)}
						</div>
						{publisher.description && (
							<p className="mt-1 text-foreground/60 text-sm">
								{publisher.description}
							</p>
						)}
						{publisher.website && (
							<a
								className="mt-2 inline-flex items-center gap-1 text-foreground/50 text-xs transition-colors hover:text-foreground"
								href={
									publisher.website.startsWith("http")
										? publisher.website
										: `https://${publisher.website}`
								}
								rel="noopener noreferrer"
								target="_blank"
							>
								<IconWorld className="size-3" />
								{publisher.website.replace(PROTOCOL_RE, "")}
							</a>
						)}
					</div>
				</div>
				{!isClaimed && (
					<a
						className="shrink-0 rounded-md border border-foreground/10 px-3 py-1.5 text-foreground/50 text-sm transition-colors hover:border-foreground/20 hover:text-foreground/80"
						href={`/publishers/${publisher.slug}/claim`}
					>
						Claim this publisher
					</a>
				)}
			</div>

			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-medium text-foreground/60 text-sm">
					{entries.length} {entries.length === 1 ? "entry" : "entries"}
				</h2>
			</div>

			{entries.length === 0 ? (
				<p className="text-foreground/40 text-sm">No published entries yet.</p>
			) : (
				<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
					{entries.map((entry) => (
						<EntryCard entry={entry} key={entry._id} />
					))}
				</div>
			)}

			{isMember && publisher.orgId && (
				<PublisherDashboard orgId={publisher.orgId} />
			)}
		</div>
	);
}
