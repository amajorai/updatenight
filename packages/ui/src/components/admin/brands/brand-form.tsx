"use client";

import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import type { BrandInput } from "@updatenight/ui/lib/admin/brands";
import { slugify } from "@updatenight/ui/lib/admin/slugify";
import { type FormEvent, useState } from "react";

export function BrandForm({
	error,
	initial,
	onCancel,
	onSubmit,
	saving,
	submitLabel,
}: {
	error: string | null;
	initial: BrandInput;
	onCancel: () => void;
	onSubmit: (values: BrandInput) => Promise<void>;
	saving: boolean;
	submitLabel: string;
}) {
	const [form, setForm] = useState<BrandInput>(initial);
	const [autoSlug, setAutoSlug] = useState(!initial.slug);

	function set<K extends keyof BrandInput>(key: K, value: BrandInput[K]) {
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
			<div className="grid grid-cols-2 gap-4">
				<div className="flex flex-col gap-1">
					<Label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="b-name"
					>
						Name <span className="text-destructive">*</span>
					</Label>
					<Input
						id="b-name"
						onChange={(e) => {
							set("name", e.target.value);
							if (autoSlug) {
								set("slug", slugify(e.target.value));
							}
						}}
						required
						value={form.name}
					/>
				</div>
				<div className="flex flex-col gap-1">
					<Label
						className="font-normal text-foreground/60 text-xs"
						htmlFor="b-slug"
					>
						Slug
					</Label>
					<Input
						id="b-slug"
						onChange={(e) => {
							set("slug", e.target.value);
							setAutoSlug(false);
						}}
						placeholder="auto"
						value={form.slug}
					/>
				</div>
			</div>
			<div className="flex flex-col gap-1">
				<Label
					className="font-normal text-foreground/60 text-xs"
					htmlFor="b-website"
				>
					Website
				</Label>
				<Input
					id="b-website"
					onChange={(e) => set("website", e.target.value)}
					placeholder="vercel.com"
					type="url"
					value={form.website}
				/>
			</div>
			<div className="flex flex-col gap-1">
				<Label
					className="font-normal text-foreground/60 text-xs"
					htmlFor="b-desc"
				>
					Description
				</Label>
				<Input
					id="b-desc"
					onChange={(e) => set("description", e.target.value)}
					value={form.description}
				/>
			</div>
			<div className="flex items-center gap-2">
				<Checkbox
					checked={form.verified}
					id="b-verified"
					onCheckedChange={(checked) => set("verified", checked === true)}
				/>
				<Label className="font-normal" htmlFor="b-verified">
					Verified brand
				</Label>
			</div>
			<CredenzaFooter className="flex-row justify-end pt-2">
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
				<Button disabled={saving} type="submit" variant="default">
					{saving ? "Saving…" : submitLabel}
				</Button>
			</CredenzaFooter>
		</form>
	);
}
