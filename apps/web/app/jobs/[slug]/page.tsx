import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JobView } from "@/src/components/jobs/job-view";
import { JobsRail } from "@/src/components/jobs/jobs-rail";
import { loadJobsViewer } from "@/src/components/jobs/jobs-viewer";
import { JsonLd } from "@/src/components/json-ld";
import { NetworkLayout } from "@/src/components/network-layout";
import { isNotFoundError } from "@/src/lib/api-error";
import { isCommunitySectionOpen } from "@/src/lib/community-sections-data";
import {
	JOBS_PATH,
	type JobPageData,
	jobPath,
	teamSettingsPath,
} from "@/src/lib/jobs";
import { breadcrumbJsonLd } from "@/src/lib/json-ld";
import { placeName } from "@/src/lib/names";
import { jobMetadata, jobPostingJsonLd } from "@/src/lib/seo/job-posting";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

interface JobPageProps {
	params: Promise<{ slug: string }>;
}

/**
 * The job, or null when there is none. Any other failure goes on to the
 * error screen: a job the API could not read is not a missing one.
 */
const getJob = cache(async (slug: string): Promise<JobPageData | null> => {
	try {
		return await serverFetch<JobPageData>(
			`/api/jobs/${encodeURIComponent(slug)}`
		);
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
});

export async function generateMetadata({
	params,
}: JobPageProps): Promise<Metadata> {
	const { slug } = await params;
	const data = await getJob(slug);
	if (!data) {
		return { robots: NO_INDEX, title: "Job not found" };
	}
	return jobMetadata(data.job, {
		boardOpen: await isCommunitySectionOpen("jobs"),
	});
}

export default async function JobPage({ params }: JobPageProps) {
	const { slug } = await params;
	const [data, viewer] = await Promise.all([getJob(slug), loadJobsViewer()]);
	if (!data) {
		notFound();
	}
	const { job } = data;
	const team = data.canEdit
		? viewer?.teams.find((item) => item.id === data.teamId)
		: undefined;
	const posting = jobPostingJsonLd(job);
	return (
		<NetworkLayout
			active="jobs"
			rightRail={<JobsRail returnTo={jobPath(job.slug)} viewer={viewer} />}
		>
			<JobView
				data={data}
				editHref={team ? teamSettingsPath(team.slug, "jobs") : null}
			/>
			{posting && <JsonLd data={posting} />}
			<JsonLd
				data={breadcrumbJsonLd([
					{ name: placeName("/jobs"), path: JOBS_PATH },
					{ name: job.title, path: jobPath(job.slug) },
				])}
			/>
		</NetworkLayout>
	);
}
