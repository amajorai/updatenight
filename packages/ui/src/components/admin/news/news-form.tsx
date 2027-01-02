"use client";

import { Button } from "@updatenight/ui/components/button";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { DateField } from "@updatenight/ui/components/date-field";
import { Input } from "@updatenight/ui/components/input";
import { SelectField } from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import type { NewsInput } from "@updatenight/ui/lib/admin/news";
import { type FormEvent, useState } from "react";

const STATUS_OPTIONS: { label: string; value: NewsInput["status"] }[] = [
	{ label: "draft", value: "draft" },
	{ label: "published", value: "published" },
];

export interface NewsFormProps {
	error: string | null;
	initial: NewsInput;
	onCancel: () => void;
	onSubmit: (values: NewsInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}

export function NewsForm({
	initial,
	submitLabel,
	onSubmit,
	onCancel,
	error,
	saving,
}: NewsFormProps) {
	const [form, setForm] = useState<NewsInput>(initial);

	function set<K extends keyof NewsInput>(key: K, value: NewsInput[K]) {
		setForm((prev) => ({ ...prev, [key]: value }));
	}

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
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
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/60 text-xs"
					htmlFor="n-title"
				>
					Title <span className="text-destructive">*</span>
				</label>
				<Input
					id="n-title"
					onChange={(e) => set("title", e.target.value)}
					required
					value={form.title}
				/>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/60 text-xs"
					htmlFor="n-summary"
				>
					Summary <span className="text-destructive">*</span>
				</label>
				<Textarea
					id="n-summary"
					onChange={(e) => set("summary", e.target.value)}
					required
					rows={3}
					value={form.summary}
				/>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="n-sourceUrl"
					>
						Source URL <span className="text-destructive">*</span>
					</label>
					<Input
						id="n-sourceUrl"
						onChange={(e) => set("sourceUrl", e.target.value)}
						required
						type="url"
						value={form.sourceUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="n-sourceName"
					>
						Source name <span className="text-destructive">*</span>
					</label>
					<Input
						id="n-sourceName"
						onChange={(e) => set("sourceName", e.target.value)}
						required
						value={form.sourceName}
					/>
				</div>
			</div>
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="n-postedAt"
					>
						Posted at <span className="text-destructive">*</span>
					</label>
					<DateField
						id="n-postedAt"
						onValueChange={(value) => set("postedAt", value)}
						required
						value={form.postedAt.slice(0, 10)}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="n-status"
					>
						Status
					</label>
					<SelectField
						className="w-full"
						id="n-status"
						onValueChange={(value) => set("status", value)}
						options={STATUS_OPTIONS}
						value={form.status}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/60 text-xs"
					htmlFor="n-topics"
				>
					Topics <span className="text-foreground/60">(comma-separated)</span>
				</label>
				<Input
					id="n-topics"
					onChange={(e) => set("topics", e.target.value)}
					placeholder="ai, tools, releases"
					value={form.topics}
				/>
			</div>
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
