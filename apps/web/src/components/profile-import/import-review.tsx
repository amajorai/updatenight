"use client";

import { IMPORT_MAX_PROJECTS } from "@updatenight/types/profile-import";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Input } from "@updatenight/ui/components/input";
import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useEffect, useId, useRef } from "react";
import {
	PANEL_FIELD,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";
import type { ProfileInput } from "@/src/lib/person-page";
import {
	currentText,
	FIELD_NAMES,
	type FieldChoice,
	isProjectListFull,
	type ProjectChoice,
	setTagline,
	toggleField,
	toggleProject,
} from "@/src/lib/profile-import";
import type { ProfileImport } from "./use-profile-import";

const QUIET = "text-[13px] text-foreground/60";

/** One suggestion as a wide checkbox: the whole frame can be pressed. */
function Choice({
	checked,
	children,
	disabled = false,
	extra,
	onToggle,
}: {
	checked: boolean;
	children: ReactNode;
	disabled?: boolean;
	/** A field that belongs to the choice, outside its label. */
	extra?: ReactNode;
	onToggle: () => void;
}) {
	const id = useId();
	return (
		<li className="rounded-2xl bg-frame">
			<label
				className={cn(
					"flex items-start gap-3 p-4",
					disabled ? "opacity-60" : "cursor-pointer"
				)}
				htmlFor={id}
			>
				<Checkbox
					checked={checked}
					className="mt-0.5"
					disabled={disabled}
					id={id}
					onCheckedChange={onToggle}
				/>
				<span className="min-w-0 flex-1 break-words text-[14px]">
					{children}
				</span>
			</label>
			{extra && <div className="px-4 pb-4 pl-11">{extra}</div>}
		</li>
	);
}

function FieldRow({
	base,
	choice,
	onToggle,
}: {
	base: ProfileInput;
	choice: FieldChoice;
	onToggle: () => void;
}) {
	const now = currentText(base, choice.field);
	return (
		<Choice checked={choice.chosen} onToggle={onToggle}>
			<span className={cn(QUIET, "block")}>
				{FIELD_NAMES[choice.field]} from {choice.source}
			</span>
			<span className="mt-0.5 block">{choice.value}</span>
			{now && (
				<span className={cn(QUIET, "mt-1 block")}>
					{choice.field === "skills" ? "Added to" : "Replaces"}: {now}
				</span>
			)}
		</Choice>
	);
}

const STATE_TEXT = {
	added: "Added to your page",
	existing: "Already on your page",
	later: "Not added yet",
} as const;

function ProjectRow({
	disabled,
	onTagline,
	onToggle,
	project,
}: {
	disabled: boolean;
	onTagline: (tagline: string) => void;
	onToggle: () => void;
	project: ProjectChoice;
}) {
	const isDone = project.state === "added" || project.state === "existing";
	return (
		<Choice
			checked={project.chosen}
			disabled={isDone || disabled}
			extra={
				project.chosen && !disabled ? (
					<Input
						aria-label={`One line about ${project.title}`}
						className={PANEL_FIELD}
						maxLength={180}
						onChange={(event) => onTagline(event.target.value)}
						placeholder="What it is, in one line"
						value={project.tagline}
					/>
				) : null
			}
			onToggle={onToggle}
		>
			<span className="block font-medium">{project.title}</span>
			{project.tagline && !project.chosen && (
				<span className="mt-0.5 block text-foreground/75">
					{project.tagline}
				</span>
			)}
			<span className={cn(QUIET, "mt-0.5 block")}>
				{project.state
					? STATE_TEXT[project.state]
					: (project.sourceUrl ?? project.demoUrl ?? project.source)}
			</span>
		</Choice>
	);
}

/** The handle of a first profile, and whether people can see the profile. */
function ProfileBasics({
	draft,
	isNew,
	setDraft,
}: Pick<ProfileImport, "draft" | "isNew" | "setDraft">) {
	return (
		<div className="space-y-3 rounded-2xl bg-frame p-4">
			{isNew && (
				<div>
					<label
						className="mb-1.5 block font-medium text-[13px]"
						htmlFor="import-handle"
					>
						Profile handle
					</label>
					<Input
						autoCapitalize="none"
						autoCorrect="off"
						className={PANEL_FIELD}
						id="import-handle"
						maxLength={24}
						onChange={(event) =>
							setDraft({ ...draft, handle: event.target.value })
						}
						spellCheck={false}
						value={draft.handle}
					/>
				</div>
			)}
			<label
				className="flex cursor-pointer items-start gap-2.5 text-[13px]"
				htmlFor="import-is-public"
			>
				<Checkbox
					checked={draft.isPublic}
					className="mt-0.5"
					id="import-is-public"
					onCheckedChange={(isPublic) => setDraft({ ...draft, isPublic })}
				/>
				<span>
					<span className="block font-medium">
						Show my profile in public discovery
					</span>
					<span className="mt-1 block text-foreground/60">
						Projects can only be added to a public profile.
					</span>
				</span>
			</label>
		</div>
	);
}

/**
 * Everything the sources found, for the member to go through. Nothing shows
 * before a source was read.
 */
export function ImportReview({
	profileImport,
}: {
	profileImport: Pick<
		ProfileImport,
		| "base"
		| "draft"
		| "isNew"
		| "saveProblem"
		| "setDraft"
		| "setSuggestions"
		| "suggestions"
	>;
}) {
	const { base, draft, isNew, saveProblem, setSuggestions, suggestions } =
		profileImport;
	const { fields, projects } = suggestions;
	const problem = useRef<HTMLParagraphElement>(null);

	// It is under a long list, and on a phone the buttons can cover it.
	useEffect(() => {
		if (saveProblem) {
			problem.current?.scrollIntoView({ block: "center" });
		}
	}, [saveProblem]);

	if (!base || fields.length + projects.length === 0) {
		return null;
	}
	const isFull = isProjectListFull(suggestions);
	return (
		<div className="space-y-6">
			{fields.length > 0 && (
				<section>
					<h2 className={SECTION_TITLE}>Pick what to keep</h2>
					<ul className="mt-2.5 space-y-2">
						{fields.map((choice) => (
							<FieldRow
								base={base}
								choice={choice}
								key={choice.id}
								onToggle={() =>
									setSuggestions((now) => toggleField(now, choice.id))
								}
							/>
						))}
					</ul>
				</section>
			)}
			{(isNew || !base.isPublic) && (
				<ProfileBasics
					draft={draft}
					isNew={isNew}
					setDraft={profileImport.setDraft}
				/>
			)}
			{projects.length > 0 && (
				<section>
					<h2 className={SECTION_TITLE}>Add projects</h2>
					<p className={cn(QUIET, "mt-1")}>
						{draft.isPublic
							? `Up to ${IMPORT_MAX_PROJECTS} at a time. They show on your page and in Projects.`
							: "Make your profile public to add projects."}
					</p>
					<ul className="mt-2.5 space-y-2">
						{projects.map((project) => (
							<ProjectRow
								disabled={!(draft.isPublic && (project.chosen || !isFull))}
								key={project.id}
								onTagline={(tagline) =>
									setSuggestions((now) => setTagline(now, project.id, tagline))
								}
								onToggle={() =>
									setSuggestions((now) => toggleProject(now, project.id))
								}
								project={project}
							/>
						))}
					</ul>
				</section>
			)}
			{saveProblem && (
				<p className="text-[13px] text-destructive" ref={problem} role="alert">
					{saveProblem}
				</p>
			)}
		</div>
	);
}
