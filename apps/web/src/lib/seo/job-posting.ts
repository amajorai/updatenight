import {
	JOB_REMOTE_LABELS,
	JOB_TYPE_LABELS,
	type JobType,
	type PublicJob,
} from "@updatenight/types/jobs";
import type { Metadata } from "next";
import { jobPath } from "../jobs";
import { absoluteUrl } from "../json-ld";
import { buildMetadata } from "./metadata";

/**
 * How a job page describes itself to search engines. Everything comes from
 * what the team wrote; a field it left out is left out here too, so no
 * salary, place or date is ever made up.
 */

const EMPLOYMENT_TYPES: Record<JobType, string> = {
	contract: "CONTRACTOR",
	"full-time": "FULL_TIME",
	internship: "INTERN",
	"part-time": "PART_TIME",
};

const WEB_ADDRESS = /^https?:\/\//i;
const PARAGRAPHS = /\r?\n(?:[ \t]*\r?\n)+/;
const LINES = /\r?\n/g;

/** The plain description as the simple HTML a JobPosting asks for. */
function descriptionHtml(text: string): string {
	const safe = text
		.trim()
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
	return safe
		.split(PARAGRAPHS)
		.map((part) => `<p>${part.replace(LINES, "<br>")}</p>`)
		.join("");
}

/** Where the work happens: remote, a place, or both for a hybrid job. */
function placeFields(job: PublicJob): Record<string, unknown> {
	if (job.remote === "remote") {
		return {
			jobLocationType: "TELECOMMUTE",
			...(job.location
				? {
						applicantLocationRequirements: {
							"@type": "AdministrativeArea",
							name: job.location,
						},
					}
				: {}),
		};
	}
	return { jobLocation: { "@type": "Place", address: job.location } };
}

/**
 * The JobPosting of an open job. Null for a closed one, and for one that is
 * done on site but names no place: search engines refuse that.
 */
export function jobPostingJsonLd(job: PublicJob) {
	if (!job.open || (job.remote !== "remote" && !job.location)) {
		return null;
	}
	const { company } = job;
	return {
		"@context": "https://schema.org",
		"@type": "JobPosting",
		title: job.title,
		description: descriptionHtml(job.description),
		datePosted: job.createdAt,
		validThrough: job.expiresAt,
		employmentType: EMPLOYMENT_TYPES[job.type],
		url: absoluteUrl(jobPath(job.slug)),
		identifier: {
			"@type": "PropertyValue",
			name: company.name,
			value: job.id,
		},
		hiringOrganization: {
			"@type": "Organization",
			name: company.name,
			sameAs: `https://${company.domain}`,
			...(company.logo && WEB_ADDRESS.test(company.logo)
				? { logo: company.logo }
				: {}),
		},
		...placeFields(job),
	};
}

/**
 * The head of a job page. It is indexed only while the job is open and the
 * job board itself is (src/lib/community-sections.ts).
 */
export function jobMetadata(
	job: PublicJob,
	{ boardOpen }: { boardOpen: boolean }
): Metadata {
	const facts = [
		JOB_TYPE_LABELS[job.type],
		JOB_REMOTE_LABELS[job.remote],
		job.location,
	].filter(Boolean);
	return buildMetadata({
		description: `${facts.join(", ")}. ${job.description}`,
		noindex: !(job.open && boardOpen),
		path: jobPath(job.slug),
		title: `${job.title} at ${job.company.name}`,
	});
}
