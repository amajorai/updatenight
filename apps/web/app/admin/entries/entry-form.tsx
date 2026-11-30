"use client";

import { CATALOG_ENTRY_KINDS } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, useState } from "react";
import type { EntryInput, EntryRow } from "./actions";
import { getEntrySlugLabel, slugify } from "./entries-helpers";
import { EntryBodyFields, EntryComponentFields } from "./entry-form-sections";

// ---------------------------------------------------------------------------
// EntryForm
// ---------------------------------------------------------------------------

export interface EntryFormProps {
	error: string | null;
	initial: EntryInput;
	libraries: EntryRow[];
	onCancel: () => void;
	onSubmit: (values: EntryInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

export function EntryForm({
	initial,
	submitLabel,
	libraries,
	onSubmit,
	onCancel,
	error,
	saving,
}: EntryFormProps) {
	const [form, setForm] = useState<EntryInput>(initial);
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		if (form.kind === "component") {
			await onSubmit({ ...form, componentSlug: form.slug });
			return;
		}
		await onSubmit(form);
	}

	return (
		<form className="space-y-4" onSubmit={handleSubmit}>
			{error && (
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">
					{error}
				</div>
			)}

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-kind"
					>
						Kind
					</label>
					<NativeSelect
						className="w-full"
						id="f-kind"
						onChange={(e) => {
							const nextKind = CATALOG_ENTRY_KINDS.find(
								(kind) => kind === e.target.value
							);
							if (!nextKind) {
								return;
							}
							setForm((previous) =>
								nextKind === "component"
									? { ...previous, kind: nextKind }
									: {
											...previous,
											kind: nextKind,
											parentLibraryId: undefined,
											componentSlug: undefined,
											componentPreview: undefined,
										}
							);
						}}
						value={form.kind}
					>
						<NativeSelectOption value="tool">tool</NativeSelectOption>
						<NativeSelectOption value="skill">skill</NativeSelectOption>
						<NativeSelectOption value="mcp">mcp</NativeSelectOption>
						<NativeSelectOption value="component-library">
							component library
						</NativeSelectOption>
						<NativeSelectOption value="component">
							component page
						</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-status"
					>
						Status
					</label>
					<NativeSelect
						className="w-full"
						id="f-status"
						onChange={(e) =>
							set("status", e.target.value as EntryInput["status"])
						}
						value={form.status}
					>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
						<NativeSelectOption value="archived">archived</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-pricing"
					>
						Pricing
					</label>
					<NativeSelect
						className="w-full"
						id="f-pricing"
						onChange={(e) =>
							set("pricing", e.target.value as EntryInput["pricing"])
						}
						value={form.pricing}
					>
						<NativeSelectOption value="free">free</NativeSelectOption>
						<NativeSelectOption value="freemium">freemium</NativeSelectOption>
						<NativeSelectOption value="paid">paid</NativeSelectOption>
						<NativeSelectOption value="open-source">
							open-source
						</NativeSelectOption>
						<NativeSelectOption value="unknown">unknown</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>

			{form.kind === "component" && (
				<EntryComponentFields form={form} libraries={libraries} set={set} />
			)}

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-name"
					>
						Name <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-name"
						onChange={(e) => {
							const newName = e.target.value;
							set("name", newName);
							if (autoSlug) {
								set("slug", slugify(newName));
							}
						}}
						required
						type="text"
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-slug"
					>
						{getEntrySlugLabel(form.kind)}{" "}
						<span className="text-red-400">*</span>
					</label>
					<Input
						id="f-slug"
						onChange={(e) => {
							setAutoSlug(false);
							set("slug", e.target.value);
						}}
						placeholder="auto-generated from name"
						required
						type="text"
						value={form.slug}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-tagline"
				>
					Tagline <span className="text-red-400">*</span>
				</label>
				<Input
					id="f-tagline"
					onChange={(e) => set("tagline", e.target.value)}
					required
					type="text"
					value={form.tagline}
				/>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-description"
				>
					Description
				</label>
				<Textarea
					id="f-description"
					onChange={(e) => set("description", e.target.value)}
					rows={3}
					value={form.description}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-homepageUrl"
					>
						Homepage URL <span className="text-red-400">*</span>
					</label>
					<Input
						id="f-homepageUrl"
						onChange={(e) => set("homepageUrl", e.target.value)}
						required
						type="url"
						value={form.homepageUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-repoUrl"
					>
						Repo URL
					</label>
					<Input
						id="f-repoUrl"
						onChange={(e) => set("repoUrl", e.target.value)}
						type="url"
						value={form.repoUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-docsUrl"
					>
						Docs URL
					</label>
					<Input
						id="f-docsUrl"
						onChange={(e) => set("docsUrl", e.target.value)}
						type="url"
						value={form.docsUrl}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="f-installSnippet"
				>
					Install snippet
				</label>
				<Textarea
					className="font-mono"
					id="f-installSnippet"
					onChange={(e) => set("installSnippet", e.target.value)}
					rows={2}
					value={form.installSnippet}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-categories"
					>
						Categories{" "}
						<span className="text-foreground/30">(comma-separated)</span>
					</label>
					<Input
						id="f-categories"
						onChange={(e) => set("categories", e.target.value)}
						placeholder="ai, productivity, dev-tools"
						type="text"
						value={form.categories}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="f-tags"
					>
						Tags <span className="text-foreground/30">(comma-separated)</span>
					</label>
					<Input
						id="f-tags"
						onChange={(e) => set("tags", e.target.value)}
						placeholder="open-source, cli"
						type="text"
						value={form.tags}
					/>
				</div>
			</div>

			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.featured}
					id="f-featured"
					onCheckedChange={(checked) => set("featured", checked === true)}
				/>
				<label
					className="cursor-pointer font-normal text-foreground/70 text-sm"
					htmlFor="f-featured"
				>
					Featured
				</label>
			</div>

			<EntryBodyFields form={form} set={set} />

			<div className="flex gap-2 pt-1">
				<Button disabled={saving} type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
			</div>
		</form>
	);
}
