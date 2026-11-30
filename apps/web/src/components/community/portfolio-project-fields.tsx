"use client";

import type { BuildCoverStyle, BuildProjectType } from "@updatenight/types";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";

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

function formText(formData: FormData, name: string): string {
	return String(formData.get(name) ?? "").trim();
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
		tags: formText(formData, "tags")
			.split(",")
			.map((tag) => tag.trim())
			.filter(Boolean),
		tagline: formText(formData, "tagline"),
		title: formText(formData, "title"),
		type: parseProjectType(formText(formData, "type")),
	};
}

/** The fields of the add project form, read back by readProjectForm. */
export function ProjectFormFields() {
	return (
		<div className="grid gap-3 sm:grid-cols-2">
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-title"
				>
					Project name
				</label>
				<Input
					id="project-title"
					maxLength={100}
					name="title"
					placeholder="Orchid"
					required
				/>
			</div>
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-type"
				>
					What is it?
				</label>
				<NativeSelect className="w-full" id="project-type" name="type">
					<NativeSelectOption value="app">App</NativeSelectOption>
					<NativeSelectOption value="tool">Developer tool</NativeSelectOption>
					<NativeSelectOption value="website">Website</NativeSelectOption>
					<NativeSelectOption value="open-source">
						Open source project
					</NativeSelectOption>
				</NativeSelect>
			</div>
			<div className="sm:col-span-2">
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-tagline"
				>
					One-line description
				</label>
				<Input
					id="project-tagline"
					maxLength={180}
					name="tagline"
					placeholder="A calmer way to plan your week."
					required
				/>
			</div>
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-category"
				>
					Category
				</label>
				<Input
					id="project-category"
					maxLength={48}
					name="category"
					placeholder="Productivity"
					required
				/>
			</div>
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-tags"
				>
					Tags
				</label>
				<Input
					id="project-tags"
					maxLength={260}
					name="tags"
					placeholder="AI, iOS, open source"
				/>
			</div>
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-demo-url"
				>
					Live project link
				</label>
				<Input
					id="project-demo-url"
					name="demoUrl"
					placeholder="https://example.com"
					type="url"
				/>
			</div>
			<div>
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-source-url"
				>
					Source code
				</label>
				<Input
					id="project-source-url"
					name="sourceUrl"
					placeholder="https://github.com/you/project"
					type="url"
				/>
			</div>
			<div className="sm:col-span-2">
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-description"
				>
					What did you build?
				</label>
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
				<label
					className="mb-1.5 block font-medium text-xs"
					htmlFor="project-cover-style"
				>
					Card color
				</label>
				<NativeSelect
					className="w-full"
					id="project-cover-style"
					name="coverStyle"
				>
					<NativeSelectOption value="violet">Violet</NativeSelectOption>
					<NativeSelectOption value="blue">Blue</NativeSelectOption>
					<NativeSelectOption value="mint">Mint</NativeSelectOption>
					<NativeSelectOption value="orange">Orange</NativeSelectOption>
				</NativeSelect>
			</div>
		</div>
	);
}
