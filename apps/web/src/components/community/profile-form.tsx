"use client";

import type { PublicBuilderProfile } from "@updatenight/types";
import { COMMUNITY_MAX_SKILLS } from "@updatenight/types/community-limits";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Input } from "@updatenight/ui/components/input";
import { SelectField } from "@updatenight/ui/components/select-field";
import { Textarea } from "@updatenight/ui/components/textarea";
import { Check, Globe2, Save } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiPut } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import {
	commaList,
	formText,
	linkProblem,
	listHint,
	listProblem,
} from "@/src/lib/form-values";
import type { ProfileInput } from "@/src/lib/person-page";
import { MapPlaceField } from "./map/map-place-field";
import { FieldLabel } from "./portfolio-project-fields";

/**
 * A text field with a mark in front (the @ of a handle, a globe): the same
 * grey fill and no outline as every other field of the form.
 */
const MARKED_FIELD =
	"flex h-9 items-center gap-1.5 rounded-3xl border border-transparent bg-input/50 px-3 transition-[color,box-shadow,background-color] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30";

const MARKED_INPUT =
	"min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm";

const SKILLS = { max: COMMUNITY_MAX_SKILLS, noun: "skill" } as const;

const ACCOUNT_TYPES = [
	{ label: "Builder", value: "builder" },
	{ label: "Employer or team", value: "employer" },
] as const;

/** What the API takes as a handle; the pattern of the field checks the same. */
const HANDLE_RULE =
	"3 to 24 letters, numbers, - and _. It starts and ends with a letter or number.";

/** What the form holds now, as the profile route takes it. */
export function readProfileForm(formData: FormData): ProfileInput {
	return {
		accountType:
			formData.get("accountType") === "employer" ? "employer" : "builder",
		bio: formText(formData, "bio"),
		displayName: formText(formData, "displayName"),
		handle: formText(formData, "handle"),
		headline: formText(formData, "headline"),
		isPublic: formData.get("isPublic") === "on",
		location: formText(formData, "location"),
		mapPlace: formText(formData, "mapPlace"),
		onMap: formData.get("onMap") === "on",
		openToWork: formData.get("openToWork") === "on",
		skills: commaList(formText(formData, "skills")),
		// Empty text, not left out: the API keeps the old link when it is missing.
		websiteUrl: formText(formData, "websiteUrl"),
	};
}

/** The profile a person shows on their page, made or changed. */
export function ProfileForm({
	defaultHandle,
	defaultName,
	onSaved,
	profile,
}: {
	defaultHandle: string;
	defaultName: string;
	onSaved: (saved: PublicBuilderProfile) => void;
	profile: PublicBuilderProfile | null;
}) {
	const [saving, setSaving] = useState(false);
	let buttonLabel = profile ? "Save profile" : "Create profile";
	if (saving) {
		buttonLabel = "Saving...";
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving) {
			return;
		}
		const payload = readProfileForm(new FormData(event.currentTarget));
		const problem =
			linkProblem(payload.websiteUrl, "website link") ??
			listProblem(payload.skills, SKILLS);
		if (problem) {
			toast.error(problem);
			return;
		}

		setSaving(true);
		try {
			const saved = await apiPut<PublicBuilderProfile>(
				"/api/community/profile/self",
				payload
			);
			toast.success("Your profile is saved");
			onSaved(saved);
		} catch (error) {
			toast.error(
				problemText(error, "Could not save your profile. Try again.")
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<form className="space-y-5" onSubmit={save}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div>
					<FieldLabel htmlFor="profile-display-name">Display name</FieldLabel>
					<Input
						defaultValue={profile?.displayName ?? defaultName}
						id="profile-display-name"
						maxLength={80}
						name="displayName"
						required
					/>
				</div>
				<div>
					<FieldLabel htmlFor="profile-handle">Profile handle</FieldLabel>
					<div className={MARKED_FIELD}>
						<span className="text-foreground/60 text-sm">@</span>
						<input
							aria-describedby="profile-handle-hint"
							autoCapitalize="none"
							autoCorrect="off"
							className={MARKED_INPUT}
							defaultValue={profile?.handle ?? defaultHandle}
							id="profile-handle"
							maxLength={24}
							minLength={3}
							name="handle"
							pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]*[a-zA-Z0-9]"
							required
							spellCheck={false}
							title={HANDLE_RULE}
						/>
					</div>
					<p
						className="mt-1.5 text-[12px] text-foreground/60"
						id="profile-handle-hint"
					>
						{HANDLE_RULE}
					</p>
					{profile && (
						<p className="mt-1.5 text-[12px] text-foreground/60">
							After a change, links to your old handle still lead to you until
							somebody else takes it.
						</p>
					)}
				</div>
				<div>
					<FieldLabel htmlFor="profile-account-type">I am here as</FieldLabel>
					<SelectField
						className="w-full"
						defaultValue={profile?.accountType ?? "builder"}
						id="profile-account-type"
						name="accountType"
						options={ACCOUNT_TYPES}
					/>
				</div>
				<div>
					<FieldLabel htmlFor="profile-headline">Headline</FieldLabel>
					<Input
						defaultValue={profile?.headline ?? ""}
						id="profile-headline"
						maxLength={120}
						name="headline"
						placeholder="iOS engineer building thoughtful apps"
					/>
				</div>
				<div>
					<FieldLabel htmlFor="profile-location">Location</FieldLabel>
					<Input
						defaultValue={profile?.location ?? ""}
						id="profile-location"
						maxLength={80}
						name="location"
						placeholder="Singapore or Remote"
					/>
				</div>
				<div>
					<FieldLabel htmlFor="profile-website">Website</FieldLabel>
					<div className={MARKED_FIELD}>
						<Globe2 className="size-3.5 shrink-0 text-foreground/35" />
						<input
							className={MARKED_INPUT}
							defaultValue={profile?.websiteUrl ?? ""}
							id="profile-website"
							name="websiteUrl"
							placeholder="https://"
							type="url"
						/>
					</div>
				</div>
			</div>
			<div>
				<FieldLabel htmlFor="profile-bio">About</FieldLabel>
				<Textarea
					className="min-h-24"
					defaultValue={profile?.bio ?? ""}
					id="profile-bio"
					maxLength={600}
					name="bio"
					placeholder="A short note about the kind of software you make."
				/>
			</div>
			<div>
				<FieldLabel htmlFor="profile-skills">Skills</FieldLabel>
				<Input
					aria-describedby="profile-skills-hint"
					defaultValue={profile?.skills.join(", ") ?? ""}
					id="profile-skills"
					name="skills"
					placeholder="TypeScript, product design, AI"
				/>
				<p
					className="mt-1.5 text-[12px] text-foreground/60"
					id="profile-skills-hint"
				>
					{listHint(SKILLS)}
				</p>
			</div>
			<div className="flex flex-col gap-3 rounded-2xl bg-input/50 p-4 sm:flex-row sm:items-center sm:justify-between">
				<label
					className="relative flex items-start gap-2.5 text-[13px]"
					htmlFor="profile-is-public"
				>
					<Checkbox
						className="mt-0.5"
						defaultChecked={profile?.isPublic ?? true}
						id="profile-is-public"
						name="isPublic"
					/>
					<span>
						<span className="block font-medium">
							Show my profile in public discovery
						</span>
						<span className="mt-1 block text-foreground/60">
							Public profiles can show up in employer searches. Turning this off
							also hides your published work and events.
						</span>
					</span>
				</label>
				<label
					className="relative flex items-start gap-2.5 text-[13px]"
					htmlFor="profile-open-to-work"
				>
					<Checkbox
						className="mt-0.5"
						defaultChecked={profile?.openToWork ?? false}
						id="profile-open-to-work"
						name="openToWork"
					/>
					<span>
						<span className="block font-medium">Open to work</span>
						<span className="mt-1 block text-foreground/60">
							Your profile says so, and Jobs shows you the open roles that fit
							your skills, stack and projects.
						</span>
					</span>
				</label>
			</div>
			<MapPlaceField
				defaultOn={profile?.onMap ?? false}
				defaultPlace={profile?.mapPlace ?? ""}
			/>
			<div className="flex justify-end">
				<button className={PRIMARY_ACTION} disabled={saving} type="submit">
					{profile ? (
						<Check aria-hidden="true" className="size-4" />
					) : (
						<Save aria-hidden="true" className="size-4" />
					)}
					{buttonLabel}
				</button>
			</div>
		</form>
	);
}
