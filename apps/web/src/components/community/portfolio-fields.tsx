import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import type { ReactNode } from "react";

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

/**
 * The fields of the add-a-project form. They are uncontrolled: the studio
 * reads them from the form data when the form is sent.
 */
export function ProjectFields() {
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
					id="project-tags"
					maxLength={260}
					name="tags"
					placeholder="AI, iOS, open source"
				/>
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
