import type { PageResult, PublicBuilderProfile } from "@updatenight/types";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Search, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/src/components/community/empty-state";
import {
	ListPager,
	NothingListed,
} from "@/src/components/community/list-pager";
import { OpenToWorkNote } from "@/src/components/community/profile-notes";
import { RailNote } from "@/src/components/community/rail-note";
import { TalentCard } from "@/src/components/community/talent-card";
import { ErrorState } from "@/src/components/error-state";
import {
	PRIMARY_ACTION,
	pillClass,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import { ListPlace } from "@/src/components/list-place";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { sectionRobots } from "@/src/lib/community-sections-data";
import { listHref, pageOf, pagesOf } from "@/src/lib/list-pages";
import { placeName } from "@/src/lib/names";
import { needsPublicProfile } from "@/src/lib/own-profile";
import { communityListMetadata } from "@/src/lib/seo/community-metadata";
import type { ListMetadataInput, SearchParams } from "@/src/lib/seo/metadata";
import { serverFetch } from "@/src/lib/server-api";

const LIST = {
	path: "/talent",
	title: placeName("/talent"),
	description:
		"Discover software builders by skill, experience, and availability.",
} satisfies ListMetadataInput;

// Indexed and listed in the sitemap once the section has 3 or more real
// entries (src/lib/community-sections.ts).
export async function generateMetadata({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
	return communityListMetadata(
		LIST,
		await searchParams,
		await sectionRobots("talent")
	);
}

const skillOptions = [
	"TypeScript",
	"AI",
	"Product design",
	"iOS",
	"Open source",
] as const;

/** One page of the list, or null when the API could not answer. */
async function getTalent(
	query: URLSearchParams
): Promise<PageResult<PublicBuilderProfile> | null> {
	try {
		return await serverFetch<PageResult<PublicBuilderProfile>>(
			`/api/community/talent?${query.toString()}`
		);
	} catch {
		return null;
	}
}

function TalentRail({ needsProfile }: { needsProfile: boolean }) {
	return (
		<div className="space-y-4">
			<RailNote href="/projects" linkLabel="Browse projects" title="Projects">
				See what people have built before you reach out.
			</RailNote>
			<RailNote
				href="/map"
				linkLabel="Open the world map"
				title={placeName("/map")}
			>
				See where builders are, from the places they chose to share.
			</RailNote>
			<OpenToWorkNote needsProfile={needsProfile} />
		</div>
	);
}

/** One page of the people, or why there are none on it. */
function PeoplePage({
	filters,
	page,
	result,
}: {
	filters: Record<string, string>;
	page: number;
	result: PageResult<PublicBuilderProfile>;
}) {
	if (result.items.length === 0) {
		return (
			<NothingListed
				filters={filters}
				noun="people"
				path="/talent"
				total={result.total}
			>
				<EmptyState
					actionHref="/portfolio"
					actionLabel="Create a public profile"
					description="Make yours public and it shows up here."
					icon={UsersRound}
					title="No people yet"
				/>
			</NothingListed>
		);
	}
	return (
		<>
			<ListPlace key={listHref("/talent", filters, page)} />
			<div className="grid gap-4 sm:grid-cols-2">
				{result.items.map((profile) => (
					<TalentCard key={profile.handle} profile={profile} />
				))}
			</div>
			<ListPager
				filters={filters}
				page={page}
				pages={pagesOf(result.total, result.limit)}
				path="/talent"
			/>
		</>
	);
}

export default async function TalentPage({
	searchParams,
}: {
	searchParams: Promise<{
		openToWork?: string;
		page?: string;
		q?: string;
		skill?: string;
	}>;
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
	const page = pageOf(params.page);
	const filters = Object.fromEntries(query);
	query.set("limit", "24");
	query.set("page", String(page));
	const [result, needsProfile] = await Promise.all([
		getTalent(query),
		needsPublicProfile(),
	]);

	return (
		<NetworkLayout
			active="talent"
			rightRail={<TalentRail needsProfile={needsProfile} />}
		>
			<div>
				<PageHeader title={placeName("/talent")} />

				<search className="mt-8 block">
					<form
						action="/talent"
						className="space-y-3"
						key={listHref("/talent", filters)}
					>
						<label className="sr-only" htmlFor="talent-search">
							Search people
						</label>
						<div className="flex h-11 items-center gap-2.5 rounded-full bg-frame pr-1.5 pl-4 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-frame-hover">
							<Search
								aria-hidden="true"
								className="size-4 shrink-0 text-foreground/40"
							/>
							<input
								className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-foreground/60"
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
								return (
									<Link
										aria-current={active ? "page" : undefined}
										className={pillClass(active)}
										href={listHref("/talent", {
											...filters,
											skill: active ? undefined : skill,
										})}
										key={skill}
									>
										{skill}
									</Link>
								);
							})}
							{/* As high as the other pills, but 44px to the finger. */}
							<label
								className={pillClass(
									false,
									"relative ml-auto cursor-pointer after:absolute after:inset-x-0 after:-inset-y-1"
								)}
								htmlFor="talent-open-to-work"
							>
								<Checkbox
									defaultChecked={params.openToWork === "true"}
									id="talent-open-to-work"
									name="openToWork"
									value="true"
								/>
								Open to work
							</label>
						</div>
					</form>
				</search>

				<div className="mt-10 flex items-baseline justify-between gap-3">
					<h2 className={SECTION_TITLE}>
						{params.skill ? `${params.skill} builders` : "Everyone"}
					</h2>
					{result && (
						<span className="flex items-center gap-1 text-[13px] text-foreground/60">
							<span>{result.total}</span>
							<span>{result.total === 1 ? "profile" : "profiles"}</span>
						</span>
					)}
				</div>
				<div className="mt-4">
					{result ? (
						<PeoplePage filters={filters} page={page} result={result} />
					) : (
						<ErrorState
							description="We could not load the people right now. Try again in a moment."
							title="The people did not load"
						/>
					)}
				</div>
			</div>
		</NetworkLayout>
	);
}
