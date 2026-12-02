"use client";

import Image from "next/image";
import Link from "next/link";

import { authClient } from "@/src/lib/auth-client";

interface NewsItem {
	_id: string;
	postedAt: string;
	sourceName: string;
	sourceUrl: string;
	summary: string;
	title: string;
	topics: string[];
}

interface DiscoveryEntry {
	_id: string;
	categories: string[];
	featured: boolean;
	kind: string;
	name: string;
	ogImage?: string;
	pricing: string;
	slug: string;
	sponsored: boolean;
	tagline: string;
}

interface CategoryRow {
	category: string;
	items: DiscoveryEntry[];
}

interface DashboardData {
	categoryRows: CategoryRow[];
	hasPersonalization: boolean;
	news: NewsItem[];
	newThisWeek: DiscoveryEntry[];
	recentlyViewed: DiscoveryEntry[];
	savedEntries: DiscoveryEntry[];
	trending: DiscoveryEntry[];
}

interface Session {
	user: {
		id: string;
		email: string;
		name?: string;
		image?: string | null;
	};
}

function EntryRow({ entry }: { entry: DiscoveryEntry }) {
	return (
		<Link
			className="flex w-64 flex-shrink-0 flex-col"
			href={`/${entry.kind}s/${entry.slug}`}
		>
			{entry.ogImage ? (
				<Image
					alt={entry.name}
					className="mb-2 aspect-video w-full rounded-lg object-cover"
					height={144}
					src={entry.ogImage}
					width={256}
				/>
			) : (
				<div className="mb-2 flex aspect-video w-full items-center justify-center rounded-lg bg-foreground/5 px-4 text-center font-bold text-foreground/20 text-sm">
					{entry.name}
				</div>
			)}
			<span className="truncate font-semibold text-foreground text-sm">
				{entry.name}
			</span>
			<span className="mt-0.5 line-clamp-2 text-foreground/50 text-xs">
				{entry.tagline}
			</span>
		</Link>
	);
}

function DiscoveryRowSection({
	title,
	badge,
	items,
	href,
}: {
	title: string;
	badge?: string;
	items: DiscoveryEntry[];
	href?: string;
}) {
	if (items.length === 0) {
		return null;
	}
	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center gap-2">
				{badge && (
					<span className="rounded bg-foreground/10 px-1.5 py-0.5 font-semibold text-[10px] text-foreground/70 uppercase tracking-wide">
						{badge}
					</span>
				)}
				<h2 className="font-semibold text-base text-foreground">{title}</h2>
				{href && (
					<Link
						className="ml-auto text-foreground/50 text-xs hover:text-foreground"
						href={href}
					>
						View all
					</Link>
				)}
			</div>
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				style={{ scrollbarWidth: "none" }}
			>
				{items.map((entry) => (
					<EntryRow entry={entry} key={entry._id} />
				))}
			</div>
		</section>
	);
}

export function DashboardClient({
	data,
	session,
}: {
	data: DashboardData;
	session: Session;
}) {
	const {
		news,
		savedEntries,
		recentlyViewed,
		categoryRows,
		trending,
		newThisWeek,
		hasPersonalization,
	} = data;

	return (
		<>
			<div className="flex items-center justify-between border-foreground/[0.06] border-b py-4">
				<div>
					<p className="font-medium text-foreground text-sm">
						{session.user.name}
					</p>
				</div>
				<button
					className="rounded-md border border-border px-3 py-1.5 text-sm"
					onClick={async () => {
						await authClient.customer.portal();
					}}
					type="button"
				>
					Manage subscription
				</button>
			</div>

			<div className="py-8">
				{hasPersonalization ? (
					<>
						{categoryRows.map((row) => (
							<DiscoveryRowSection
								badge="For You"
								items={row.items}
								key={row.category}
								title={`Because you're into ${row.category}`}
							/>
						))}

						{savedEntries.length > 0 && (
							<DiscoveryRowSection
								badge="Saved"
								href="/library"
								items={savedEntries}
								title="Recently saved"
							/>
						)}

						{recentlyViewed.length > 0 && (
							<DiscoveryRowSection
								items={recentlyViewed}
								title="Continue exploring"
							/>
						)}
					</>
				) : (
					<div className="mb-10 rounded-xl border border-foreground/[0.06] bg-foreground/[0.02] p-8 text-center">
						<p className="mb-1 font-medium text-foreground text-sm">
							Your feed will personalize as you explore
						</p>
						<p className="mb-4 text-foreground/40 text-xs">
							Save tools, skills, and MCP servers to see recommendations based
							on your interests.
						</p>
						<Link
							className="text-primary text-xs hover:underline"
							href="/tools"
						>
							Browse the catalog
						</Link>
					</div>
				)}

				<DiscoveryRowSection
					badge="Trending"
					items={trending}
					title="Trending This Week"
				/>

				<DiscoveryRowSection
					badge="New"
					href="/tools"
					items={newThisWeek}
					title="New This Week"
				/>

				{news.length > 0 && (
					<section>
						<div className="mb-4 flex items-center justify-between">
							<h2 className="font-semibold text-base text-foreground">
								Latest news
							</h2>
							<Link
								className="text-foreground/40 text-xs transition-colors hover:text-foreground"
								href="/news"
							>
								See all
							</Link>
						</div>
						<div className="divide-y divide-foreground/[0.06]">
							{news.map((item) => (
								<article className="py-3" key={item._id}>
									<a
										className="group block"
										href={item.sourceUrl}
										rel="noopener noreferrer"
										target="_blank"
									>
										<p className="font-medium text-foreground text-sm transition-colors group-hover:text-foreground/70">
											{item.title}
										</p>
										<p className="mt-1 line-clamp-2 text-foreground/50 text-xs">
											{item.summary}
										</p>
										<p className="mt-1 text-foreground/30 text-xs">
											{item.sourceName}
										</p>
									</a>
								</article>
							))}
						</div>
					</section>
				)}
			</div>
		</>
	);
}
