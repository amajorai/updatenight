import { describe, expect, test } from "bun:test";
import type { PublicJob } from "@updatenight/types/jobs";
import { SITE_URL } from "../site";
import { jobMetadata, jobPostingJsonLd } from "./job-posting";
import { NOINDEX_FOLLOW } from "./metadata";

const JOB: PublicJob = {
	applyUrl: "https://acme.test/apply",
	company: {
		domain: "acme.test",
		logo: "https://acme.test/logo.png",
		name: "Acme",
	},
	createdAt: "2026-12-01T00:00:00.000Z",
	description: "Build <the> editor.\nWith us.\n\nEvery day & night.",
	expiresAt: "2027-01-30T00:00:00.000Z",
	id: "6757c0ffee0000000000abcd",
	location: "",
	open: true,
	remote: "remote",
	role: "engineering",
	salary: "$120k to $150k",
	slug: "editor-engineer-1a2b3c",
	stack: ["React"],
	title: "Editor engineer",
	type: "full-time",
};

describe("the structured data of a job", () => {
	test("says what the team wrote", () => {
		expect(jobPostingJsonLd(JOB)).toEqual({
			"@context": "https://schema.org",
			"@type": "JobPosting",
			datePosted: JOB.createdAt,
			description:
				"<p>Build &lt;the&gt; editor.<br>With us.</p><p>Every day &amp; night.</p>",
			employmentType: "FULL_TIME",
			hiringOrganization: {
				"@type": "Organization",
				logo: "https://acme.test/logo.png",
				name: "Acme",
				sameAs: "https://acme.test",
			},
			identifier: { "@type": "PropertyValue", name: "Acme", value: JOB.id },
			jobLocationType: "TELECOMMUTE",
			title: "Editor engineer",
			url: `${SITE_URL}/jobs/editor-engineer-1a2b3c`,
			validThrough: JOB.expiresAt,
		});
	});

	test("never turns free words about pay into a salary", () => {
		expect(JSON.stringify(jobPostingJsonLd(JOB))).not.toContain("120k");
	});

	test("names the place of a job that has one", () => {
		const onsite = jobPostingJsonLd({
			...JOB,
			location: "Berlin",
			remote: "onsite",
		});
		expect(onsite).toMatchObject({
			jobLocation: { "@type": "Place", address: "Berlin" },
		});
		expect(onsite).not.toHaveProperty("jobLocationType");
		expect(jobPostingJsonLd({ ...JOB, location: "Europe" })).toMatchObject({
			applicantLocationRequirements: { name: "Europe" },
			jobLocationType: "TELECOMMUTE",
		});
	});

	test("a closed job and one without a place have none", () => {
		expect(jobPostingJsonLd({ ...JOB, open: false })).toBeNull();
		expect(jobPostingJsonLd({ ...JOB, remote: "onsite" })).toBeNull();
	});

	test("leaves out a logo that is not on the web", () => {
		const posting = jobPostingJsonLd({
			...JOB,
			company: { ...JOB.company, logo: "data:image/png;base64,AAAA" },
		});
		expect(posting?.hiringOrganization).not.toHaveProperty("logo");
	});
});

describe("the head of a job page", () => {
	test("names the job and the company", () => {
		const meta = jobMetadata(JOB, { boardOpen: true });
		expect(meta.title).toBe("Editor engineer at Acme");
		expect(meta.alternates?.canonical).toBe("/jobs/editor-engineer-1a2b3c");
		expect(meta.robots).toEqual({ follow: true, index: true });
		expect(meta.description).toStartWith("Full time, Remote. Build");
	});

	test("a closed job, or a board not open yet, stays out of the index", () => {
		expect(
			jobMetadata({ ...JOB, open: false }, { boardOpen: true }).robots
		).toEqual(NOINDEX_FOLLOW);
		expect(jobMetadata(JOB, { boardOpen: false }).robots).toEqual(
			NOINDEX_FOLLOW
		);
	});
});
