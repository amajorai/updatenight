"use client";

import type { BuildCoverStyle, BuildProjectType } from "@updatenight/types";
import { COMMUNITY_MAX_TAGS } from "@updatenight/types/community-limits";
import { Input } from "@updatenight/ui/components/input";
import {
	SelectField,
	type SelectOption,
} from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import type { ReactNode } from "react";
import { commaList, formText, listHint } from "@/src/lib/form-values";

/** What the tags field of a project takes. */
export const PROJECT_TAGS = { max: COMMUNITY_MAX_TAGS, noun: "tag" } as const;

const PROJECT_TYPES = [
	{ label: "App", value: "app" },
	{ label: "Developer tool", value: "tool" },
	{ label: "Website", value: "website" },
	{ label: "Open source project", value: "open-source" },
] as const satisfies readonly SelectOption<BuildProjectType>[];

const COVER_STYLES = [
	{ label: "Violet", value: "violet" },
	{ label: "Blue", value: "blue" },
	{ label: "Mint", value: "mint" },
	{ label: "Orange", value: "orange" },
] as const satisfies readonly SelectOption<BuildCoverStyle>[];

interface ProjectPayload {
	category: string;
	coverStyle: BuildCoverStyle;
	demoUrl?: string;
	description: string;
	sourceUrl?: string;
	tagline: string;
	tags: string[];
	title: string;
	type: BuildProjectType;
}

function parseProjectType(value: string): BuildProjectType {
	if (value === "tool" || value === "website" || value === "open-source") {
		return value;
	}
	return "app";
}

function parseCoverStyle(value: string): BuildCoverStyle {
	if (value === "orange" || value === "mint" || value === "blue") {
		return value;
	}
	return "violet";
}

export function readProjectForm(formData: FormData): ProjectPayload {
	return {
		category: formText(formData, "category"),
		coverStyle: parseCoverStyle(formText(formData, "coverStyle")),
		description: formText(formData, "description"),
		demoUrl: formText(formData, "demoUrl") || undefined,
		sourceUrl: formText(formData, "sourceUrl") || undefined,
		tags: commaList(formText(formData, "tags")),
		tagline: formText(formData, "tagline"),
		title: formText(formData, "title"),
		type: parseProjectType(formText(formData, "type")),
	};
}

/** The label over a field in the portfolio forms. */
export function FieldLabel({
	children,
	htmlFor,
}: {
	children: ReactNode;
	htmlFor: string;
}) {
	return (
		<label className="mb-1.5 block font-medium text-[13px]" htmlFor={htmlFor}>
			{children}
		</label>
	);
}

/** The fields of the add project form, read back by readProjectForm. */
export function ProjectFormFields() {
	return (
		<div className="grid gap-3 sm:grid-cols-2">
			<div>
				<FieldLabel htmlFor="project-title">Project name</FieldLabel>
				<Input
					id="project-title"
					maxLength={100}
					name="title"
					placeholder="Orchid"
					required
				/>
			</div>
			<div>
				<FieldLabel htmlFor="project-type">What is it?</FieldLabel>
				<SelectField
					className="w-full"
					id="project-type"
					name="type"
					options={PROJECT_TYPES}
				/>
			</div>
			<div className="sm:col-span-2">
				<FieldLabel htmlFor="project-tagline">One-line description</FieldLabel>
				<Input
					id="project-tagline"
					maxLength={180}
					name="tagline"
					placeholder="A calmer way to plan your week."
					required
				/>
			</div>
			<div>
				<FieldLabel htmlFor="project-category">Category</FieldLabel>
				<Input
					id="project-category"
					maxLength={48}
					name="category"
					placeholder="Productivity"
					required
				/>
			</div>
			<div>
				<FieldLabel htmlFor="project-tags">Tags</FieldLabel>
				<Input
					aria-describedby="project-tags-hint"
					id="project-tags"
					name="tags"
					placeholder="AI, iOS, open source"
				/>
				<p
					className="mt-1.5 text-[12px] text-foreground/60"
					id="project-tags-hint"
				>
					{listHint(PROJECT_TAGS)}
				</p>
			</div>
			<div>
				<FieldLabel htmlFor="project-demo-url">Live project link</FieldLabel>
				<Input
					id="project-demo-url"
					name="demoUrl"
					placeholder="https://example.com"
					type="url"
				/>
			</div>
			<div>
				<FieldLabel htmlFor="project-source-url">Source code</FieldLabel>
				<Input
					id="project-source-url"
					name="sourceUrl"
					placeholder="https://github.com/you/project"
					type="url"
				/>
			</div>
			<div className="sm:col-span-2">
				<FieldLabel htmlFor="project-description">
					What did you build?
				</FieldLabel>
				<Textarea
					className="min-h-24"
					id="project-description"
					maxLength={2400}
					name="description"
					placeholder="Explain what it does, who it is for, and how you built it."
					required
				/>
			</div>
			<div>
				<FieldLabel htmlFor="project-cover-style">Frame color</FieldLabel>
				<SelectField
					className="w-full"
					id="project-cover-style"
					name="coverStyle"
					options={COVER_STYLES}
				/>
			</div>
		</div>
	);
}
