import * as React from "react";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Label } from "@updatenight/ui/components/label";
import { Input } from "@updatenight/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type EntryInput, slugify } from "./entries-shared";

// ---------------------------------------------------------------------------
// EntryForm — used for both create and edit
// ---------------------------------------------------------------------------

export interface EntryFormProps {
	initial: EntryInput;
	submitLabel: string;
	onSubmit: (values: EntryInput) => Promise<void>;
	onCancel: () => void;
	error: string | null;
	saving: boolean;
}

export function EntryForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
	error,
	saving,
}: EntryFormProps) {
	const [form, setForm] = React.useState<EntryInput>(initial);
	const [autoSlug, setAutoSlug] = React.useState(!initial.slug);

	function set<K extends keyof EntryInput>(key: K, value: EntryInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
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
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-kind">Kind</Label>
					<NativeSelect className="w-full" id="f-kind" onChange={(e) => set("kind", e.target.value as EntryInput["kind"])} value={form.kind}>
						<NativeSelectOption value="tool">tool</NativeSelectOption>
						<NativeSelectOption value="skill">skill</NativeSelectOption>
						<NativeSelectOption value="mcp">mcp</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-status">Status</Label>
					<NativeSelect className="w-full" id="f-status" onChange={(e) => set("status", e.target.value as EntryInput["status"])} value={form.status}>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
						<NativeSelectOption value="archived">archived</NativeSelectOption>
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-pricing">Pricing</Label>
					<NativeSelect className="w-full" id="f-pricing" onChange={(e) => set("pricing", e.target.value as EntryInput["pricing"])} value={form.pricing}>
						<NativeSelectOption value="free">free</NativeSelectOption>
						<NativeSelectOption value="freemium">freemium</NativeSelectOption>
						<NativeSelectOption value="paid">paid</NativeSelectOption>
						<NativeSelectOption value="open-source">open-source</NativeSelectOption>
						<NativeSelectOption value="unknown">unknown</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-name">Name <span className="text-red-400">*</span></Label>
					<Input
						id="f-name"
						onChange={(e) => {
							const newName = e.target.value;
							set("name", newName);
							if (autoSlug) set("slug", slugify(newName));
						}}
						required
						type="text"
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-slug">Slug <span className="text-red-400">*</span></Label>
					<Input
						id="f-slug"
						onChange={(e) => { setAutoSlug(false); set("slug", e.target.value); }}
						placeholder="auto-generated from name"
						type="text"
						value={form.slug}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-tagline">Tagline <span className="text-red-400">*</span></Label>
				<Input id="f-tagline" onChange={(e) => set("tagline", e.target.value)} required type="text" value={form.tagline} />
			</div>

			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-description">Description</Label>
				<Textarea className="resize-y" id="f-description" onChange={(e) => set("description", e.target.value)} rows={3} value={form.description} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-homepageUrl">Homepage URL <span className="text-red-400">*</span></Label>
					<Input id="f-homepageUrl" onChange={(e) => set("homepageUrl", e.target.value)} required type="url" value={form.homepageUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-repoUrl">Repo URL</Label>
					<Input id="f-repoUrl" onChange={(e) => set("repoUrl", e.target.value)} type="url" value={form.repoUrl} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-docsUrl">Docs URL</Label>
					<Input id="f-docsUrl" onChange={(e) => set("docsUrl", e.target.value)} type="url" value={form.docsUrl} />
				</div>
			</div>

			<div className="flex flex-col gap-1">
				<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-installSnippet">Install snippet</Label>
				<Textarea className="resize-y font-mono" id="f-installSnippet" onChange={(e) => set("installSnippet", e.target.value)} rows={2} value={form.installSnippet} />
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-categories">
						Categories <span className="text-foreground/30">(comma-separated)</span>
					</Label>
					<Input id="f-categories" onChange={(e) => set("categories", e.target.value)} placeholder="ai, productivity, dev-tools" type="text" value={form.categories} />
				</div>
				<div className="flex flex-col gap-1">
					<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-tags">
						Tags <span className="text-foreground/30">(comma-separated)</span>
					</Label>
					<Input id="f-tags" onChange={(e) => set("tags", e.target.value)} placeholder="open-source, cli" type="text" value={form.tags} />
				</div>
			</div>

			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.featured}
					id="f-featured"
					onCheckedChange={(checked) => set("featured", Boolean(checked))}
				/>
				<Label className="cursor-pointer text-sm text-foreground/70 font-normal" htmlFor="f-featured">Featured</Label>
			</div>

			<details className="group rounded border border-foreground/10">
				<summary className="cursor-pointer select-none px-3 py-2 text-foreground/50 text-xs font-medium hover:text-foreground/70">
					Body (detailed write-up)
				</summary>
				<div className="space-y-4 border-t border-foreground/10 p-3">
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyOverview">Overview</Label>
						<Textarea className="resize-y" id="f-bodyOverview" onChange={(e) => set("bodyOverview", e.target.value)} placeholder="3-5 sentence factual explanation of the tool..." rows={3} value={form.bodyOverview} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyUseCases">Use Cases</Label>
						<Textarea className="resize-y" id="f-bodyUseCases" onChange={(e) => set("bodyUseCases", e.target.value)} placeholder="Who uses it and when..." rows={2} value={form.bodyUseCases} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyKeyFeatures">
							Key Features <span className="text-foreground/30">(one per line)</span>
						</Label>
						<Textarea className="resize-y" id="f-bodyKeyFeatures" onChange={(e) => set("bodyKeyFeatures", e.target.value)} placeholder={"Supports streaming responses\nBuilt-in retry logic\nOpenAI-compatible API"} rows={4} value={form.bodyKeyFeatures} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyLimitations">Limitations</Label>
						<Textarea className="resize-y" id="f-bodyLimitations" onChange={(e) => set("bodyLimitations", e.target.value)} placeholder="Known constraints or gotchas..." rows={2} value={form.bodyLimitations} />
					</div>
					<div className="flex flex-col gap-1">
						<Label className="text-foreground/50 text-xs font-normal" htmlFor="f-bodyGettingStarted">Getting Started</Label>
						<Textarea className="resize-y" id="f-bodyGettingStarted" onChange={(e) => set("bodyGettingStarted", e.target.value)} placeholder="First steps beyond installation..." rows={2} value={form.bodyGettingStarted} />
					</div>
				</div>
			</details>

			<div className="flex gap-2 pt-1">
				<Button disabled={saving} size="sm" type="submit">
					{saving ? "Saving…" : submitLabel}
				</Button>
				<Button onClick={onCancel} size="sm" type="button" variant="ghost">Cancel</Button>
			</div>
		</form>
	);
}
