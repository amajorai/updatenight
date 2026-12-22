"use client";

import { entryPagePath } from "@updatenight/types/entry-path";
import {
	TOOL_REQUEST_KINDS,
	TOOL_REQUEST_PRICING,
	type ToolRequestDraft,
	type ToolRequestKind,
	type ToolRequestMatch,
	type ToolRequestPricing,
} from "@updatenight/types/tool-request";
import type { ToolRequestRow } from "@updatenight/ui/components/admin/requests/requests-columns";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	aiCheckText,
	type DraftForm,
	KIND_LABELS,
	NOT_REVIEWED,
	PRICING_LABELS,
	VERDICT_CLASSES,
	VERDICT_LABELS,
} from "@updatenight/ui/lib/admin/tool-requests";
import type { ReactNode } from "react";

// The parts of the request review dialog: the AI check, the entry form and
// links to directory entries.

export const LABEL = "font-normal text-foreground/50 text-xs";

/** The draft the form starts from when a request has none stored. */
export function startingDraft(row: ToolRequestRow): ToolRequestDraft {
	return (
		row.draft ?? {
			kind: row.kind ?? "tool",
			name: row.name || row.ogTitle || "",
			tagline: "",
			description: row.ogDescription ?? "",
			homepageUrl: row.url,
			categories: [],
			tags: [],
			pricing: "unknown",
		}
	);
}

export function EntryLink({ entry }: { entry: ToolRequestMatch }) {
	const href = entryPagePath(entry);
	return href ? (
		<a
			className="font-medium underline underline-offset-3 hover:text-foreground"
			href={href}
			rel="noopener noreferrer"
			target="_blank"
		>
			{entry.name}
		</a>
	) : (
		<span className="font-medium">{entry.name}</span>
	);
}

export function Section({
	children,
	title,
}: {
	children: ReactNode;
	title: string;
}) {
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="font-medium text-foreground/70 text-sm">{title}</h3>
			{children}
		</section>
	);
}

export function AiCheck({
	busy,
	onRerun,
	row,
}: {
	busy: boolean;
	onRerun?: () => void;
	row: ToolRequestRow;
}) {
	const review = row.aiReview;
	const verdict = review?.state === "done" ? review.verdict : undefined;
	const when = review?.reviewedAt ?? review?.attemptedAt;
	return (
		<Section title="AI check">
			<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-3 ring-1 ring-foreground/5">
				<div className="flex flex-wrap items-center gap-2">
					<span
						className={`rounded-full px-1.5 py-0.5 font-medium text-xs ${verdict ? VERDICT_CLASSES[verdict] : "bg-foreground/10 text-muted-foreground"}`}
					>
						{verdict ? VERDICT_LABELS[verdict] : NOT_REVIEWED}
					</span>
					{review?.model && (
						<span className="text-muted-foreground text-xs">
							{review.model}
							{when ? (
								<>
									, <LocalTime format="dateTime" value={when} />
								</>
							) : null}
						</span>
					)}
					{onRerun && (
						<Button
							className="ml-auto"
							disabled={busy}
							onClick={onRerun}
							size="xs"
							type="button"
							variant="ghost"
						>
							{review ? "Run again" : "Run AI check"}
						</Button>
					)}
				</div>
				<p className="text-foreground/70 text-sm leading-relaxed">
					{aiCheckText(review)}
				</p>
			</div>
		</Section>
	);
}

export function DraftFields({
	form,
	onChange,
}: {
	form: DraftForm;
	onChange: (next: DraftForm) => void;
}) {
	function set<K extends keyof DraftForm>(key: K, value: DraftForm[K]) {
		onChange({ ...form, [key]: value });
	}
	return (
		<Section title="Directory entry">
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-name">
						Name
					</Label>
					<Input
						id="tr-name"
						maxLength={80}
						onChange={(e) => set("name", e.target.value)}
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-kind">
						Type
					</Label>
					<NativeSelect
						className="w-full"
						id="tr-kind"
						onChange={(e) => set("kind", e.target.value as ToolRequestKind)}
						value={form.kind}
					>
						{TOOL_REQUEST_KINDS.map((kind) => (
							<NativeSelectOption key={kind} value={kind}>
								{KIND_LABELS[kind]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1 sm:col-span-2">
					<Label className={LABEL} htmlFor="tr-tagline">
						Tagline
					</Label>
					<Input
						id="tr-tagline"
						maxLength={140}
						onChange={(e) => set("tagline", e.target.value)}
						value={form.tagline}
					/>
				</div>
				<div className="flex flex-col gap-1 sm:col-span-2">
					<Label className={LABEL} htmlFor="tr-description">
						Description
					</Label>
					<Textarea
						id="tr-description"
						maxLength={1000}
						onChange={(e) => set("description", e.target.value)}
						value={form.description}
					/>
				</div>
				<div className="flex flex-col gap-1 sm:col-span-2">
					<Label className={LABEL} htmlFor="tr-homepage">
						Homepage
					</Label>
					<Input
						id="tr-homepage"
						onChange={(e) => set("homepageUrl", e.target.value)}
						type="url"
						value={form.homepageUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-repo">
						Repository
					</Label>
					<Input
						id="tr-repo"
						onChange={(e) => set("repoUrl", e.target.value)}
						type="url"
						value={form.repoUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-docs">
						Docs
					</Label>
					<Input
						id="tr-docs"
						onChange={(e) => set("docsUrl", e.target.value)}
						type="url"
						value={form.docsUrl}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-categories">
						Categories, comma separated
					</Label>
					<Input
						id="tr-categories"
						onChange={(e) => set("categories", e.target.value)}
						value={form.categories}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-tags">
						Tags, comma separated
					</Label>
					<Input
						id="tr-tags"
						onChange={(e) => set("tags", e.target.value)}
						value={form.tags}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label className={LABEL} htmlFor="tr-pricing">
						Pricing
					</Label>
					<NativeSelect
						className="w-full"
						id="tr-pricing"
						onChange={(e) =>
							set("pricing", e.target.value as ToolRequestPricing)
						}
						value={form.pricing}
					>
						{TOOL_REQUEST_PRICING.map((pricing) => (
							<NativeSelectOption key={pricing} value={pricing}>
								{PRICING_LABELS[pricing]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
			</div>
		</Section>
	);
}
