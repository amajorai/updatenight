import type { PageResult } from "@updatenight/types";
import type { PublicJob } from "@updatenight/types/jobs";
import type { Metadata } from "next";
import { ErrorState } from "@/src/components/error-state";
import { JobFilterBar } from "@/src/components/jobs/job-filters";
import {
	AllMatches,
	JobList,
	MatchesForYou,
} from "@/src/components/jobs/job-list";
import { JobsRail } from "@/src/components/jobs/jobs-rail";
import { loadJobsViewer } from "@/src/components/jobs/jobs-viewer";
import { JsonLd } from "@/src/components/json-ld";
import { ListPlace } from "@/src/components/list-place";
import { NetworkLayout } from "@/src/components/network-layout";
import { PageHeader } from "@/src/components/page-header";
import { isCommunitySectionOpen } from "@/src/lib/community-sections-data";
import {
	hasJobFilters,
	JOBS_PATH,
	type JobSearchParams,
	jobPath,
	jobsQuery,
	parseJobFilters,
} from "@/src/lib/jobs";
import { placeName } from "@/src/lib/names";
import { buildListMetadata } from "@/src/lib/seo/metadata";
import { itemListJsonLd } from "@/src/lib/seo/structured-data";
import { serverFetch } from "@/src/lib/server-api";

interface JobsPageProps {
	searchParams: Promise<JobSearchParams>;
}

// Indexed and listed in the sitemap once there are 3 or more open jobs
// (src/lib/community-sections.ts). A filtered list never is.
export async function generateMetadata({
	searchParams,
}: JobsPageProps): Promise<Metadata> {
	return buildListMetadata(
		{
			description:
				"Open jobs from teams that proved their domain. Filter by role, tools and remote, and see which ones fit your profile.",
			empty: !(await isCommunitySectionOpen("jobs")),
			path: JOBS_PATH,
			title: placeName("/jobs"),
		},
		await searchParams
	);
}

/** One page of the list, or null when the API could not answer. */
async function getJobs(
	query: URLSearchParams
): Promise<PageResult<PublicJob> | null> {
	try {
		return await serverFetch<PageResult<PublicJob>>(
			`/api/jobs?${query.toString()}`
		);
	} catch {
		return null;
	}
}

export default async function JobsPage({ searchParams }: JobsPageProps) {
	const params = await searchParams;
	const filters = parseJobFilters(params);
	const matchesOnly = params.view === "matches";
	const [result, viewer] = await Promise.all([
		matchesOnly ? null : getJobs(jobsQuery(filters)),
		loadJobsViewer(),
	]);
	const plain = !hasJobFilters(filters) && filters.page === 1;

	return (
		<NetworkLayout active="jobs" rightRail={<JobsRail viewer={viewer} />}>
			<PageHeader
				subtitle="Open jobs from teams that proved their domain."
				title={placeName("/jobs")}
			/>
			<ListPlace key={matchesOnly ? "matches" : `${jobsQuery(filters)}`} />
			{matchesOnly ? (
				<AllMatches viewer={viewer} />
			) : (
				<>
					<div className="mt-8">
						<JobFilterBar filters={filters} />
					</div>
					{plain && <MatchesForYou viewer={viewer} />}
					{result ? (
						<JobList filters={filters} result={result} />
					) : (
						<div className="mt-10">
							<ErrorState description="We could not load the jobs right now. The problem is on our side. Try again in a moment." />
						</div>
					)}
				</>
			)}
			{/* Between a phone and a wide screen there is no right column and no
			    drawer for it, so its cards stand under the list. */}
			<div className="mt-10 hidden sm:block xl:hidden">
				<JobsRail viewer={viewer} />
			</div>
			{plain && !matchesOnly && result && result.items.length > 0 && (
				<JsonLd
					data={itemListJsonLd({
						items: result.items.map((job) => ({
							name: job.title,
							path: jobPath(job.slug),
						})),
						name: placeName("/jobs"),
						path: JOBS_PATH,
					})}
				/>
			)}
		</NetworkLayout>
	);
}
