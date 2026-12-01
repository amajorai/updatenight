import type { PageResult, PublicBuilderProfile } from "@updatenight/types";
import { Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import { RailNote } from "@/src/components/community/rail-note";
import { TalentCard } from "@/src/components/community/talent-card";
import {
	pillClass,
	PRIMARY_ACTION,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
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
			<RailNote
				href="/projects"
				linkLabel="Browse projects"
				title="A better first conversation"
			>
				Start with the work. A public portfolio gives you context before you
				reach out.
			</RailNote>
			<RailNote
				href="/portfolio"
				linkLabel="Create your builder profile"
				title="Building software?"
			>
				Add your skills and availability so teams can find you.
			</RailNote>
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
				<PageHeader
					eyebrow="Builder network"
					subtitle="Search people who build software. See their projects, skills, and whether they are open to opportunities."
					title="Find the person behind the work."
				/>

				<search className="mt-8 block">
					<form action="/talent" className="space-y-3">
						<label className="sr-only" htmlFor="talent-search">
							Search builders
						</label>
						<div className="flex h-11 items-center gap-2.5 rounded-full bg-frame pr-1.5 pl-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover">
							<Search
								aria-hidden="true"
								className="size-4 shrink-0 text-foreground/40"
							/>
							<input
								className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/40"
								defaultValue={params.q}
								id="talent-search"
								maxLength={100}
								name="q"
								placeholder="Name, skill, or what they build"
							/>
							{params.skill && (
								<input name="skill" type="hidden" value={params.skill} />
							)}
							<button
								className={`${PRIMARY_ACTION} h-8 px-4 text-[13px]`}
								type="submit"
							>
								Search
							</button>
						</div>
						<div className="flex flex-wrap items-center gap-1.5">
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
										aria-current={active ? "page" : undefined}
										className={pillClass(active)}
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
							<label className={pillClass(false, "ml-auto cursor-pointer")}>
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

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>
						{params.skill ? `${params.skill} builders` : "People to explore"}
					</h2>
					<span className="flex items-center gap-1 text-[13px] text-foreground/45">
						<span>{result.total}</span>
						<span>{result.total === 1 ? "profile" : "profiles"}</span>
					</span>
				</div>
				{result.items.length > 0 ? (
					<div className="mt-4 grid gap-4 sm:grid-cols-2">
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
