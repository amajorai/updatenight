"use client";

import { COMPONENT_DEMO_IDS } from "@updatenight/types";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	type EntryInput,
	type EntryRow,
	makeComponentPreview,
} from "@updatenight/ui/lib/admin/entries";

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
			<label className="font-normal text-foreground/50 text-xs" htmlFor={id}>
				{label}
			</label>
			<NativeSelect
				className="w-full"
				id={id}
				onChange={(e) => {
					const option = options.find((o) => o.value === e.target.value);
					if (option) {
						onChange(option.value);
					}
				}}
				value={value}
			>
				{options.map((option) => (
					<NativeSelectOption key={option.value} value={option.value}>
						{option.label.toLowerCase()}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</div>
	);
}

export function EntryComponentFields({
	form,
	libraries,
	set,
}: EntryFormSectionProps & { libraries: EntryRow[] }) {
	return (
		<div className="rounded-lg border border-border bg-muted/20 p-4">
			<p className="mb-3 font-medium text-sm">Component page</p>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-parent-library"
					>
						Library folder <span className="text-red-400">*</span>
					</label>
					<NativeSelect
						className="w-full"
						id="f-parent-library"
						onChange={(e) => set("parentLibraryId", e.target.value)}
						required
						value={form.parentLibraryId ?? ""}
					>
						<NativeSelectOption disabled value="">
							Choose a component library
						</NativeSelectOption>
						{libraries
							.filter((library) => library.status !== "archived")
							.map((library) => (
								<NativeSelectOption key={library._id} value={library._id}>
									{library.name}
								</NativeSelectOption>
							))}
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-component-preview-type"
					>
						Preview type <span className="text-red-400">*</span>
					</label>
					<NativeSelect
						className="w-full"
						id="f-component-preview-type"
						onChange={(e) =>
							set("componentPreview", makeComponentPreview(e.target.value))
						}
						required
						value={form.componentPreview?.type ?? ""}
					>
						<NativeSelectOption disabled value="">
							Choose a preview
						</NativeSelectOption>
						<NativeSelectOption value="demo">
							Live shadcn demo
						</NativeSelectOption>
						<NativeSelectOption value="image">Screenshot</NativeSelectOption>
						<NativeSelectOption value="video">Video</NativeSelectOption>
					</NativeSelect>
				</div>
				{form.componentPreview?.type === "demo" && (
					<div className="flex flex-col gap-1 sm:col-span-2">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-component-demo"
						>
							Live demo <span className="text-red-400">*</span>
						</label>
						<NativeSelect
							className="w-full"
							id="f-component-demo"
							onChange={(e) => {
								const demoId = COMPONENT_DEMO_IDS.find(
									(value) => value === e.target.value
								);
								if (demoId) {
									set("componentPreview", { type: "demo", demoId });
								}
							}}
							required
							value={form.componentPreview.demoId}
						>
							{COMPONENT_DEMO_IDS.map((demoId) => (
								<NativeSelectOption key={demoId} value={demoId}>
									{demoId}
								</NativeSelectOption>
							))}
						</NativeSelect>
					</div>
				)}
				{(form.componentPreview?.type === "image" ||
					form.componentPreview?.type === "video") && (
					<div className="flex flex-col gap-1 sm:col-span-2">
						<label
							className="font-normal text-foreground/50 text-xs"
							htmlFor="f-component-preview-url"
						>
							HTTPS preview URL <span className="text-red-400">*</span>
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
		<details className="group rounded border border-foreground/10">
			<summary className="cursor-pointer select-none px-3 py-2 font-medium text-foreground/50 text-xs hover:text-foreground/70">
				Body (detailed write-up)
			</summary>
			<div className="space-y-4 border-foreground/10 border-t p-3">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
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
						className="font-normal text-foreground/50 text-xs"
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
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-bodyKeyFeatures"
					>
						Key Features{" "}
						<span className="text-foreground/30">(one per line)</span>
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
						className="font-normal text-foreground/50 text-xs"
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
						className="font-normal text-foreground/50 text-xs"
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
