import type { PageResult, PublicBuilderProfile } from "@updatenight/types";
import { buttonVariants } from "@updatenight/ui/components/button";
import { ArrowUpRight, Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { TalentCard } from "@/src/components/community/talent-card";
import { NetworkLayout } from "@/src/components/network-layout";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Find builders",
	description:
		"Discover software builders by skill, experience, and availability.",
};

const skillOptions = [
	"TypeScript",
	"AI",
	"Product design",
	"iOS",
	"Open source",
] as const;

async function getTalent(
	query: URLSearchParams
): Promise<PageResult<PublicBuilderProfile>> {
	try {
		return await serverFetch<PageResult<PublicBuilderProfile>>(
			`/api/community/talent?${query.toString()}`
		);
	} catch {
		return { items: [], limit: 24, page: 1, total: 0 };
	}
}

function TalentRail() {
	return (
		<div className="space-y-4">
			<section className="rounded-2xl border border-border/70 bg-card p-4">
				<UsersRound className="size-4 text-foreground/45" />
				<p className="mt-3 font-semibold text-sm">
					A better first conversation
				</p>
				<p className="mt-1.5 text-foreground/50 text-xs leading-relaxed">
					Start with the work. A public portfolio gives you context before you
					reach out.
				</p>
				<Link
					className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href="/projects"
				>
					Browse projects <ArrowUpRight className="size-3.5" />
				</Link>
			</section>
			<section className="rounded-2xl bg-foreground p-4 text-background">
				<p className="font-semibold text-sm">Building software?</p>
				<p className="mt-1.5 text-background/65 text-xs leading-relaxed">
					Add your skills and availability so teams can find you.
				</p>
				<Link
					className="mt-3 inline-flex items-center gap-1 font-semibold text-xs hover:underline"
					href="/portfolio"
				>
					Create your builder profile <ArrowUpRight className="size-3.5" />
				</Link>
			</section>
		</div>
	);
}

export default async function TalentPage({
	searchParams,
}: {
	searchParams: Promise<{ openToWork?: string; q?: string; skill?: string }>;
}) {
	const params = await searchParams;
	const query = new URLSearchParams();
	if (params.q) {
		query.set("q", params.q);
	}
	if (params.skill) {
		query.set("skill", params.skill);
	}
	if (params.openToWork === "true") {
		query.set("openToWork", "true");
	}
	query.set("limit", "24");
	const result = await getTalent(query);

	return (
		<NetworkLayout active="talent" rightRail={<TalentRail />}>
			<div>
				<div>
					<p className="font-medium text-[10px] text-foreground/40 uppercase tracking-[0.14em]">
						Builder network / People
					</p>
					<h1 className="mt-2 font-semibold text-3xl tracking-[-0.04em] sm:text-4xl">
						Find the person behind the work.
					</h1>
					<p className="mt-2 max-w-2xl text-foreground/55 text-sm leading-relaxed">
						Search people who build software. See their projects, skills, and
						whether they are open to opportunities.
					</p>
				</div>

				<search className="mt-6 block">
					<form action="/talent" className="space-y-3">
						<label className="sr-only" htmlFor="talent-search">
							Search builders
						</label>
						<div className="flex h-11 items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 focus-within:ring-2 focus-within:ring-ring">
							<Search className="size-4 shrink-0 text-foreground/40" />
							<input
								className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-foreground/35"
								defaultValue={params.q}
								id="talent-search"
								maxLength={100}
								name="q"
								placeholder="Name, skill, or what they build"
							/>
							{params.skill && (
								<input name="skill" type="hidden" value={params.skill} />
							)}
							<button className={buttonVariants({ size: "sm" })} type="submit">
								Search
							</button>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							{skillOptions.map((skill) => {
								const active =
									params.skill?.toLowerCase() === skill.toLowerCase();
								const nextQuery = new URLSearchParams();
								if (params.q) {
									nextQuery.set("q", params.q);
								}
								if (!active) {
									nextQuery.set("skill", skill);
								}
								if (params.openToWork === "true") {
									nextQuery.set("openToWork", "true");
								}
								return (
									<Link
										className={
											active
												? "rounded-full bg-foreground px-3 py-1.5 font-medium text-background text-xs"
												: "rounded-full border border-border px-3 py-1.5 font-medium text-foreground/55 text-xs hover:border-foreground/25 hover:text-foreground"
										}
										href={
											"/talent" +
											(nextQuery.size ? `?${nextQuery.toString()}` : "")
										}
										key={skill}
									>
										{skill}
									</Link>
								);
							})}
							<label className="ml-auto inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-foreground/55 text-xs">
								<input
									className="size-3.5 accent-foreground"
									defaultChecked={params.openToWork === "true"}
									name="openToWork"
									type="checkbox"
									value="true"
								/>
								Open to work
							</label>
						</div>
					</form>
				</search>

				<div className="mt-7 flex items-center justify-between gap-3">
					<h2 className="font-semibold text-base">
						{params.skill ? `${params.skill} builders` : "People to explore"}
					</h2>
					<span className="flex items-center gap-1 text-foreground/40 text-xs">
						<span>{result.total}</span>
						<span>{result.total === 1 ? "profile" : "profiles"}</span>
					</span>
				</div>
				{result.items.length > 0 ? (
					<div className="mt-4 grid gap-3 sm:grid-cols-2">
						{result.items.map((profile) => (
							<TalentCard key={profile.handle} profile={profile} />
						))}
					</div>
				) : (
					<div className="mt-4">
						<EmptyState
							actionHref="/portfolio"
							actionLabel="Create a public profile"
							description="Public builder profiles will show up here with the skills and work they choose to share."
							icon={UsersRound}
							title="Meet the first builders"
						/>
					</div>
				)}
			</div>
		</NetworkLayout>
	);
}
