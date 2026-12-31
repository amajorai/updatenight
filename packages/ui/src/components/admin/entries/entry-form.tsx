"use client";

import type { CatalogEntryKind } from "@updatenight/types";
import {
	EntryBodyFields,
	EntryComponentFields,
	EntrySelectField,
} from "@updatenight/ui/components/admin/entries/entry-form-sections";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	ENTRY_PRICINGS,
	ENTRY_STATUSES,
	type EntryInput,
	type EntryRow,
	entryKindOptions,
	getEntrySlugLabel,
} from "@updatenight/ui/lib/admin/entries";
import { slugify } from "@updatenight/ui/lib/admin/slugify";
import { type FormEvent, useState } from "react";

export interface EntryFormProps {
	error: string | null;
	initial: EntryInput;
	/** The kinds the app can store, offered in the Kind menu. */
	kinds: readonly CatalogEntryKind[];
	libraries: EntryRow[];
	onCancel: () => void;
	onSubmit: (values: EntryInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

export function EntryForm({
	initial,
	submitLabel,
	kinds,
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

	// Only component pages keep the library, component slug and preview.
	function changeKind(kind: CatalogEntryKind) {
		setForm((previous) =>
			kind === "component"
				? { ...previous, kind }
				: {
						...previous,
						kind,
						parentLibraryId: undefined,
						componentSlug: undefined,
						componentPreview: undefined,
					}
		);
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
				<div
					className="rounded bg-destructive/10 px-3 py-2 text-destructive text-sm"
					role="alert"
				>
					{error}
				</div>
			)}

			<div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
				<EntrySelectField
					id="f-kind"
					label="Kind"
					onChange={changeKind}
					options={entryKindOptions(kinds)}
					value={form.kind}
				/>
				<EntrySelectField
					id="f-status"
					label="Status"
					onChange={(status) => set("status", status)}
					options={ENTRY_STATUSES}
					value={form.status}
				/>
				<EntrySelectField
					id="f-pricing"
					label="Pricing"
					onChange={(pricing) => set("pricing", pricing)}
					options={ENTRY_PRICINGS}
					value={form.pricing}
				/>
			</div>

			{form.kind === "component" && (
				<EntryComponentFields form={form} libraries={libraries} set={set} />
			)}

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-name"
					>
						Name <span className="text-destructive">*</span>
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
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-slug"
					>
						{getEntrySlugLabel(form.kind)}{" "}
						<span className="text-destructive">*</span>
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
					className="font-normal text-foreground/60 text-xs"
					htmlFor="f-tagline"
				>
					Tagline <span className="text-destructive">*</span>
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
					className="font-normal text-foreground/60 text-xs"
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
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-homepageUrl"
					>
						Homepage URL <span className="text-destructive">*</span>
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
						className="font-normal text-foreground/60 text-xs"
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
						className="font-normal text-foreground/60 text-xs"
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
					className="font-normal text-foreground/60 text-xs"
					htmlFor="f-installSnippet"
				>
					Install snippet
				</label>
				<Textarea
					id="f-installSnippet"
					onChange={(e) => set("installSnippet", e.target.value)}
					rows={2}
					value={form.installSnippet}
				/>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-categories"
					>
						Categories{" "}
						<span className="text-foreground/60">(comma-separated)</span>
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
						className="font-normal text-foreground/60 text-xs"
						htmlFor="f-tags"
					>
						Tags <span className="text-foreground/60">(comma-separated)</span>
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

			<CredenzaFooter className="flex-row justify-start pt-1 sm:justify-start">
				<Button disabled={saving} type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
			</CredenzaFooter>
		</form>
	);
}
