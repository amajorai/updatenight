"use client";

import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, useState } from "react";
import type { NewsInput } from "./actions";

// ---------------------------------------------------------------------------
// NewsForm
// ---------------------------------------------------------------------------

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
				<div className="rounded bg-red-500/10 px-3 py-2 text-red-400 text-sm">
					{error}
				</div>
			)}
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-title"
				>
					Title <span className="text-red-400">*</span>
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
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-summary"
				>
					Summary <span className="text-red-400">*</span>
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
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-sourceUrl"
					>
						Source URL <span className="text-red-400">*</span>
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
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-sourceName"
					>
						Source name <span className="text-red-400">*</span>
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
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-postedAt"
					>
						Posted at <span className="text-red-400">*</span>
					</label>
					<Input
						id="n-postedAt"
						onChange={(e) => set("postedAt", e.target.value)}
						required
						type="date"
						value={form.postedAt.slice(0, 10)}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<label
						className="font-normal text-foreground/50 text-xs"
						htmlFor="n-status"
					>
						Status
					</label>
					<NativeSelect
						className="w-full"
						id="n-status"
						onChange={(e) =>
							set("status", e.target.value as NewsInput["status"])
						}
						value={form.status}
					>
						<NativeSelectOption value="draft">draft</NativeSelectOption>
						<NativeSelectOption value="published">published</NativeSelectOption>
					</NativeSelect>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<label
					className="font-normal text-foreground/50 text-xs"
					htmlFor="n-topics"
				>
					Topics <span className="text-foreground/30">(comma-separated)</span>
				</label>
				<Input
					id="n-topics"
					onChange={(e) => set("topics", e.target.value)}
					placeholder="ai, tools, releases"
					value={form.topics}
				/>
			</div>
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
