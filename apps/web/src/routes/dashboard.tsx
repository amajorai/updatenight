import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Button } from "@updatenight/ui/components/button";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { NewsCard } from "@updatenight/ui/components/news-card";

import { PageHeader } from "@/components/page-header";
import { getPayment } from "@/functions/get-payment";
import { getUser } from "@/functions/get-user";
import { authClient } from "@/lib/auth-client";

const fetchFeedData = createServerFn({ method: "GET" }).handler(async () => {
	const { connectMongo, News, Entry } = await import("@updatenight/db");
	await connectMongo();

	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const [rawNews, rawEntries] = await Promise.all([
		News.find({ status: "published" })
			.sort({ postedAt: -1 })
			.limit(6)
			.lean() as Promise<any[]>,
		Entry.find({ status: "published" })
			.sort({ publishedAt: -1 })
			.limit(12)
			.lean() as Promise<any[]>,
	]);

	return {
		news: rawNews.map((n) => ({
			_id: n._id.toString(),
			title: n.title as string,
			summary: n.summary as string,
			sourceUrl: n.sourceUrl as string,
			sourceName: n.sourceName as string,
			postedAt: (n.postedAt as Date).toISOString(),
			topics: (n.topics ?? []) as string[],
		})),
		entries: rawEntries.map((e) => ({
			_id: e._id.toString(),
			kind: e.kind as "tool" | "skill" | "mcp",
			slug: e.slug as string,
			name: e.name as string,
			tagline: e.tagline as string,
			pricing: e.pricing as "free" | "freemium" | "paid" | "open-source" | "unknown",
			categories: (e.categories ?? []) as string[],
			ogImage: (e.ogImage ?? undefined) as string | undefined,
			sponsored: (e.sponsored ?? false) as boolean,
			featured: (e.featured ?? false) as boolean,
		})),
	};
});

export const Route = createFileRoute("/dashboard")({
	component: RouteComponent,
	beforeLoad: async () => {
		const session = await getUser();
		const customerState = await getPayment();
		return { session, customerState };
	},
	loader: async ({ context }) => {
		if (!context.session) {
			throw redirect({ to: "/login" });
		}
		const feed = await fetchFeedData();
		return { feed };
	},
});

function RouteComponent() {
	const { session, customerState } = Route.useRouteContext();
	const { feed } = Route.useLoaderData();

	const hasProSubscription =
		(customerState?.activeSubscriptions?.length ?? 0) > 0;

	return (
		<div className="container mx-auto max-w-5xl px-4">
			<div className="flex items-center justify-between border-b border-foreground/[0.06] py-4">
				<div>
					<p className="text-sm font-medium text-foreground">
						{session?.user.name}
					</p>
					<p className="text-xs text-foreground/40">
						{hasProSubscription ? "Pro plan" : "Free plan"}
					</p>
				</div>
				{hasProSubscription ? (
					<Button
						size="sm"
						variant="outline"
						onClick={async function handlePortal() {
							await authClient.customer.portal();
						}}
					>
						Manage subscription
					</Button>
				) : (
					<Button
						size="sm"
						onClick={async function handleUpgrade() {
							await authClient.checkout({ slug: "pro" });
						}}
					>
						Upgrade to Pro
					</Button>
				)}
			</div>

			<div className="flex flex-col gap-10 py-8">
				{feed.news.length > 0 && (
					<section>
						<div className="mb-4 flex items-center justify-between">
							<PageHeader title="Latest news" />
							<Link
								className="text-xs text-foreground/40 transition-colors hover:text-foreground"
								to="/news"
							>
								See all
							</Link>
						</div>
						<div className="divide-y divide-foreground/[0.06]">
							{feed.news.map((item) => (
								<NewsCard
									item={{ ...item, postedAt: new Date(item.postedAt) }}
									key={item._id}
								/>
							))}
						</div>
					</section>
				)}

				{feed.entries.length > 0 && (
					<section>
						<div className="mb-4 flex items-center justify-between">
							<PageHeader title="Recently added" />
							<Link
								className="text-xs text-foreground/40 transition-colors hover:text-foreground"
								to="/tools"
							>
								See all
							</Link>
						</div>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
							{feed.entries.map((entry) => (
								<EntryCard entry={entry} key={entry._id} />
							))}
						</div>
					</section>
				)}
			</div>
		</div>
	);
}
