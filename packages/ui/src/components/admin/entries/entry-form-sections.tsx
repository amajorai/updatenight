"use client";

import { COMPONENT_DEMO_IDS } from "@updatenight/types";
import { Input } from "@updatenight/ui/components/input";
import { SelectField } from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	type EntryInput,
	type EntryRow,
	makeComponentPreview,
} from "@updatenight/ui/lib/admin/entries";

const PREVIEW_OPTIONS = [
	{ label: "Live shadcn demo", value: "demo" },
	{ label: "Screenshot", value: "image" },
	{ label: "Video", value: "video" },
];
const DEMO_OPTIONS = COMPONENT_DEMO_IDS.map((demoId) => ({
	label: demoId,
	value: demoId,
}));

type SetEntryField = <K extends keyof EntryInput>(
	key: K,
	value: EntryInput[K]
) => void;

interface EntryFormSectionProps {
	form: EntryInput;
	set: SetEntryField;
}

/** A labelled menu of `options`, shown in lower case. */
export function EntrySelectField<TValue extends string>({
	id,
	label,
	onChange,
	options,
	value,
}: {
	id: string;
	label: string;
	onChange: (value: TValue) => void;
	options: { label: string; value: TValue }[];
	value: TValue;
}) {
	return (
		<div className="flex flex-col gap-1">
			<label className="font-normal text-foreground/60 text-xs" htmlFor={id}>
				{label}
			</label>
			<SelectField
				className="w-full"
				id={id}
				onValueChange={onChange}
				options={options.map((option) => ({
					label: option.label.toLowerCase(),
					value: option.value,
				}))}
				value={value}
			/>
		</div>
	);
}

export function EntryComponentFields({
	form,
	libraries,
	set,
}: EntryFormSectionProps & { libraries: EntryRow[] }) {
	return (
		<div className="rounded-2xl bg-foreground/[0.04] p-4">
			<p className="mb-3 font-medium text-sm">Component page</p>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-parent-library"
					>
						Library folder <span className="text-destructive">*</span>
					</label>
					<SelectField
						className="w-full"
						id="f-parent-library"
						onValueChange={(value) => set("parentLibraryId", value)}
						options={libraries
							.filter((library) => library.status !== "archived")
							.map((library) => ({ label: library.name, value: library._id }))}
						placeholder="Choose a component library"
						required
						value={form.parentLibraryId ?? ""}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-component-preview-type"
					>
						Preview type <span className="text-destructive">*</span>
					</label>
					<SelectField
						className="w-full"
						id="f-component-preview-type"
						onValueChange={(value) =>
							set("componentPreview", makeComponentPreview(value))
						}
						options={PREVIEW_OPTIONS}
						placeholder="Choose a preview"
						required
						value={form.componentPreview?.type ?? ""}
					/>
				</div>
				{form.componentPreview?.type === "demo" && (
					<div className="flex flex-col gap-1 sm:col-span-2">
						<label
							className="font-normal text-foreground/60 text-xs"
							htmlFor="f-component-demo"
						>
							Live demo <span className="text-destructive">*</span>
						</label>
						<SelectField
							className="w-full"
							id="f-component-demo"
							onValueChange={(demoId) =>
								set("componentPreview", { type: "demo", demoId })
							}
							options={DEMO_OPTIONS}
							required
							value={form.componentPreview.demoId}
						/>
					</div>
				)}
				{(form.componentPreview?.type === "image" ||
					form.componentPreview?.type === "video") && (
					<div className="flex flex-col gap-1 sm:col-span-2">
						<label
							className="font-normal text-foreground/60 text-xs"
							htmlFor="f-component-preview-url"
						>
							HTTPS preview URL <span className="text-destructive">*</span>
						</label>
						<Input
							id="f-component-preview-url"
							onChange={(e) => {
								const preview = form.componentPreview;
								if (preview?.type === "image" || preview?.type === "video") {
									set("componentPreview", {
										...preview,
										url: e.target.value,
									});
								}
							}}
							required
							type="url"
							value={form.componentPreview.url}
						/>
						<p className="text-muted-foreground text-xs">
							Media stays in the gallery; remote component code is never run.
						</p>
					</div>
				)}
			</div>
		</div>
	);
}

export function EntryBodyFields({ form, set }: EntryFormSectionProps) {
	return (
		<details className="group motion-details rounded-xl bg-foreground/[0.04]">
			<summary className="cursor-pointer select-none px-3 py-2 font-medium text-foreground/60 text-xs hover:text-foreground/70">
				Body (detailed write-up)
			</summary>
			<div className="space-y-4 p-3 pt-1">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-bodyOverview"
					>
						Overview
					</label>
					<Textarea
						id="f-bodyOverview"
						onChange={(e) => set("bodyOverview", e.target.value)}
						placeholder="3-5 sentence factual explanation of the tool..."
						rows={3}
						value={form.bodyOverview}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-bodyUseCases"
					>
						Use Cases
					</label>
					<Textarea
						id="f-bodyUseCases"
						onChange={(e) => set("bodyUseCases", e.target.value)}
						placeholder="Who uses it and when..."
						rows={2}
						value={form.bodyUseCases}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-bodyKeyFeatures"
					>
						Key Features{" "}
						<span className="text-foreground/60">(one per line)</span>
					</label>
					<Textarea
						id="f-bodyKeyFeatures"
						onChange={(e) => set("bodyKeyFeatures", e.target.value)}
						placeholder={
							"Supports streaming responses\nBuilt-in retry logic\nOpenAI-compatible API"
						}
						rows={4}
						value={form.bodyKeyFeatures}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-bodyLimitations"
					>
						Limitations
					</label>
					<Textarea
						id="f-bodyLimitations"
						onChange={(e) => set("bodyLimitations", e.target.value)}
						placeholder="Known constraints or gotchas..."
						rows={2}
						value={form.bodyLimitations}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-bodyGettingStarted"
					>
						Getting Started
					</label>
					<Textarea
						id="f-bodyGettingStarted"
						onChange={(e) => set("bodyGettingStarted", e.target.value)}
						placeholder="First steps beyond installation..."
						rows={2}
						value={form.bodyGettingStarted}
					/>
				</div>
			</div>
		</details>
	);
}
