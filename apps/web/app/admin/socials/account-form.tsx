"use client";

import { AdminFormDialog } from "@updatenight/ui/components/admin/admin-form-dialog";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Switch } from "@updatenight/ui/components/switch";
import { type FormEvent, useId, useState } from "react";
import type { AccountInput } from "./actions";
import {
	isSocialPlatform,
	linksFor,
	PLATFORM_INFO,
	SOCIAL_PLATFORMS,
	type SocialAccount,
	type SocialPlatform,
	type TregLink,
} from "./socials-types";

/** What the dialog opens on: an account to change, or a new one. */
export type AccountDraft =
	| { account: SocialAccount; kind: "edit" }
	| { kind: "new"; linkId: number | null; platform: SocialPlatform };

function startingValues(draft: AccountDraft): AccountInput {
	if (draft.kind === "edit") {
		const { id: _id, ...rest } = draft.account;
		return rest;
	}
	const info = PLATFORM_INFO[draft.platform];
	return {
		platform: draft.platform,
		label: `Update Night on ${info.label}`,
		handle: "",
		resourceRef: "",
		tregConnectionId: draft.linkId,
		enabled: true,
		defaultSuffix: "",
		maxLength: info.defaultMaxLength,
	};
}

function linkName(link: TregLink): string {
	return link.resourceName || link.name || `Treg link ${link.id}`;
}

export function AccountForm({
	busy,
	draft,
	error,
	links,
	onClose,
	onSave,
}: {
	busy: boolean;
	draft: AccountDraft | null;
	error: string | null;
	links: readonly TregLink[];
	onClose: () => void;
	onSave: (input: AccountInput) => void;
}) {
	return (
		<AdminFormDialog
			onClose={onClose}
			open={draft !== null}
			title={draft?.kind === "edit" ? "Change account" : "Add account"}
		>
			{draft && (
				<AccountFields
					busy={busy}
					draft={draft}
					error={error}
					// A new draft starts the fields over.
					key={draft.kind === "edit" ? draft.account.id : draft.platform}
					links={links}
					onClose={onClose}
					onSave={onSave}
				/>
			)}
		</AdminFormDialog>
	);
}

function AccountFields({
	busy,
	draft,
	error,
	links,
	onClose,
	onSave,
}: {
	busy: boolean;
	draft: AccountDraft;
	error: string | null;
	links: readonly TregLink[];
	onClose: () => void;
	onSave: (input: AccountInput) => void;
}) {
	const id = useId();
	const [values, setValues] = useState<AccountInput>(() =>
		startingValues(draft)
	);
	const info = PLATFORM_INFO[values.platform];
	const choices = linksFor(links, values.platform);
	const set = (patch: Partial<AccountInput>) =>
		setValues((current) => ({ ...current, ...patch }));

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		onSave(values);
	};

	return (
		<form
			className="flex min-h-0 flex-col gap-4 overflow-y-auto overflow-x-hidden px-1 pb-1"
			onSubmit={submit}
		>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-platform`}>Network</Label>
					<NativeSelect
						className="w-full"
						disabled={draft.kind === "edit"}
						id={`${id}-platform`}
						onChange={(event) => {
							const next = event.target.value;
							if (isSocialPlatform(next)) {
								set({
									platform: next,
									tregConnectionId: null,
									maxLength: PLATFORM_INFO[next].defaultMaxLength,
								});
							}
						}}
						value={values.platform}
					>
						{SOCIAL_PLATFORMS.map((platform) => (
							<NativeSelectOption key={platform} value={platform}>
								{PLATFORM_INFO[platform].label}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-link`}>Treg link</Label>
					<NativeSelect
						className="w-full"
						id={`${id}-link`}
						onChange={(event) =>
							set({
								tregConnectionId: event.target.value
									? Number(event.target.value)
									: null,
							})
						}
						value={values.tregConnectionId ?? ""}
					>
						<NativeSelectOption value="">
							{choices.length > 0 ? "Treg picks the link" : "None linked yet"}
						</NativeSelectOption>
						{choices.map((link) => (
							<NativeSelectOption key={link.id} value={link.id}>
								{linkName(link)}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-label`}>Name</Label>
					<Input
						id={`${id}-label`}
						maxLength={100}
						onChange={(event) => set({ label: event.target.value })}
						required
						value={values.label}
					/>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-handle`}>Handle (optional)</Label>
					<Input
						autoCapitalize="none"
						autoComplete="off"
						id={`${id}-handle`}
						maxLength={120}
						onChange={(event) => set({ handle: event.target.value })}
						spellCheck={false}
						value={values.handle}
					/>
				</div>
				{info.needsTarget && (
					<div className="flex min-w-0 flex-col gap-2 sm:col-span-2">
						<Label htmlFor={`${id}-target`}>{info.targetLabel}</Label>
						<Input
							aria-describedby={`${id}-target-hint`}
							autoCapitalize="none"
							autoComplete="off"
							id={`${id}-target`}
							maxLength={200}
							onChange={(event) => set({ resourceRef: event.target.value })}
							required
							spellCheck={false}
							value={values.resourceRef}
						/>
						<p className="text-foreground/60 text-xs" id={`${id}-target-hint`}>
							{info.targetHint}
						</p>
					</div>
				)}
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-suffix`}>Add to every post (optional)</Label>
					<Input
						id={`${id}-suffix`}
						maxLength={200}
						onChange={(event) => set({ defaultSuffix: event.target.value })}
						value={values.defaultSuffix}
					/>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-max`}>Longest post</Label>
					<Input
						id={`${id}-max`}
						inputMode="numeric"
						max={5000}
						min={40}
						onChange={(event) =>
							set({ maxLength: Number(event.target.value) || 0 })
						}
						required
						type="number"
						value={values.maxLength || ""}
					/>
				</div>
			</div>
			<label
				className="flex items-center justify-between gap-4 text-sm"
				htmlFor={`${id}-enabled`}
			>
				<span>Post to this account</span>
				<Switch
					checked={values.enabled}
					id={`${id}-enabled`}
					onCheckedChange={(checked) => set({ enabled: checked })}
				/>
			</label>
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				<Button disabled={busy} size="sm" type="submit">
					{busy ? "Saving" : "Save account"}
				</Button>
				<Button
					disabled={busy}
					onClick={onClose}
					size="sm"
					type="button"
					variant="ghost"
				>
					Cancel
				</Button>
			</div>
		</form>
	);
}
