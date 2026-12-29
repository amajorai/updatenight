"use client";

import {
	JOB_REMOTE,
	JOB_REMOTE_LABELS,
	JOB_ROLE_LABELS,
	JOB_ROLES,
	JOB_TYPE_LABELS,
	JOB_TYPES,
	MAX_JOB_TOOLS,
} from "@updatenight/types/jobs";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@updatenight/ui/components/field";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { Textarea } from "@updatenight/ui/components/textarea";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import {
	type DraftProblem,
	draftProblem,
	isDraftField,
	JOB_DESCRIPTION_MIN,
	JOB_DRAFT_MAX,
	type JobDraft,
} from "@/src/lib/job-draft";
import { changeJob, JobError, postJob, type TeamJob } from "./jobs-api";

type TextField = keyof typeof JOB_DRAFT_MAX;

interface JobFormProps {
	/** What the form starts with: the job, or what was typed before. */
	initial: JobDraft;
	/** The job to edit; null posts a new one. */
	job: TeamJob | null;
	onCancel: () => void;
	/** Every change, so closing the form by accident loses nothing. */
	onDraft: (draft: JobDraft) => void;
	/** The API wants a verified domain first. */
	onNeedsDomain: () => void;
	onSaved: (job: TeamJob) => void;
	orgId: string;
}

/** One labelled field, with its hint and what is wrong with it. */
function FormField({
	children,
	hint,
	id,
	label,
	problem,
}: {
	children: ReactNode;
	hint?: string;
	id: string;
	label: string;
	problem: string | null;
}) {
	return (
		<Field className="gap-1.5" data-invalid={problem ? true : undefined}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			{children}
			{hint && <FieldDescription>{hint}</FieldDescription>}
			<FieldError id={`${id}-problem`}>{problem}</FieldError>
		</Field>
	);
}

function JobForm({
	initial,
	job,
	onCancel,
	onDraft,
	onNeedsDomain,
	onSaved,
	orgId,
}: JobFormProps) {
	const formId = useId();
	const [draft, setDraft] = useState(initial);
	const [problem, setProblem] = useState<DraftProblem | null>(null);
	const [saving, setSaving] = useState(false);

	const idOf = (field: keyof JobDraft) => `${formId}-${field}`;
	const problemOf = (field: keyof JobDraft) =>
		problem?.field === field ? problem.message : null;

	function change(patch: Partial<JobDraft>) {
		const next = { ...draft, ...patch };
		setDraft(next);
		onDraft(next);
		if (problem && problem.field in patch) {
			setProblem(null);
		}
	}

	function show(next: DraftProblem) {
		setProblem(next);
		document.getElementById(idOf(next.field))?.focus();
	}

	async function save(event: FormEvent) {
		event.preventDefault();
		const wrong = draftProblem(draft);
		if (wrong) {
			show(wrong);
			return;
		}
		setSaving(true);
		try {
			onSaved(
				job
					? await changeJob(orgId, job.id, draft)
					: await postJob(orgId, draft)
			);
		} catch (error) {
			if (error instanceof JobError && error.needsDomain) {
				onNeedsDomain();
			} else if (error instanceof JobError && isDraftField(error.field)) {
				show({ field: error.field, message: error.message });
			} else {
				toast.error((error as Error).message);
			}
		} finally {
			setSaving(false);
		}
	}

	/** What every field of the form shares. */
	const control = (field: keyof JobDraft) => ({
		"aria-describedby": problemOf(field) ? `${idOf(field)}-problem` : undefined,
		"aria-invalid": problemOf(field) ? true : undefined,
		id: idOf(field),
		name: field,
	});
	const text = (field: TextField) => ({
		...control(field),
		autoComplete: "off",
		maxLength: JOB_DRAFT_MAX[field],
		value: draft[field],
	});

	return (
		<form className="grid gap-5" noValidate onSubmit={save}>
			<FormField
				id={idOf("title")}
				label="Job title"
				problem={problemOf("title")}
			>
				<Input
					{...text("title")}
					onChange={(event) => change({ title: event.target.value })}
					placeholder="Frontend engineer"
				/>
			</FormField>
			<div className="grid gap-5 sm:grid-cols-3">
				<FormField id={idOf("role")} label="Role" problem={problemOf("role")}>
					<NativeSelect
						{...control("role")}
						className="w-full"
						onChange={(event) =>
							change({
								role:
									JOB_ROLES.find((role) => role === event.target.value) ?? "",
							})
						}
						value={draft.role}
					>
						<NativeSelectOption value="">Pick a role</NativeSelectOption>
						{JOB_ROLES.map((role) => (
							<NativeSelectOption key={role} value={role}>
								{JOB_ROLE_LABELS[role]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</FormField>
				<FormField
					id={idOf("remote")}
					label="Where they work"
					problem={problemOf("remote")}
				>
					<NativeSelect
						{...control("remote")}
						className="w-full"
						onChange={(event) =>
							change({
								remote:
									JOB_REMOTE.find((kind) => kind === event.target.value) ?? "",
							})
						}
						value={draft.remote}
					>
						<NativeSelectOption value="">Pick one</NativeSelectOption>
						{JOB_REMOTE.map((kind) => (
							<NativeSelectOption key={kind} value={kind}>
								{JOB_REMOTE_LABELS[kind]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</FormField>
				<FormField id={idOf("type")} label="Type" problem={problemOf("type")}>
					<NativeSelect
						{...control("type")}
						className="w-full"
						onChange={(event) =>
							change({
								type:
									JOB_TYPES.find((type) => type === event.target.value) ??
									draft.type,
							})
						}
						value={draft.type}
					>
						{JOB_TYPES.map((type) => (
							<NativeSelectOption key={type} value={type}>
								{JOB_TYPE_LABELS[type]}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</FormField>
			</div>
			<div className="grid gap-5 sm:grid-cols-2">
				<FormField
					hint="A city, a country or a time zone."
					id={idOf("location")}
					label="Place (optional)"
					problem={problemOf("location")}
				>
					<Input
						{...text("location")}
						onChange={(event) => change({ location: event.target.value })}
						placeholder="Singapore"
					/>
				</FormField>
				<FormField
					hint="Shown as you write it."
					id={idOf("salary")}
					label="Pay (optional)"
					problem={problemOf("salary")}
				>
					<Input
						{...text("salary")}
						onChange={(event) => change({ salary: event.target.value })}
					/>
				</FormField>
			</div>
			<FormField
				hint={`Up to ${MAX_JOB_TOOLS}, with commas between them. People are matched on these.`}
				id={idOf("stack")}
				label="Tools and languages"
				problem={problemOf("stack")}
			>
				<Input
					{...text("stack")}
					onChange={(event) => change({ stack: event.target.value })}
					placeholder="TypeScript, React, Postgres"
				/>
			</FormField>
			<FormField
				hint={`Plain text, at least ${JOB_DESCRIPTION_MIN} characters.`}
				id={idOf("description")}
				label="About the job"
				problem={problemOf("description")}
			>
				<Textarea
					{...text("description")}
					className="min-h-40"
					onChange={(event) => change({ description: event.target.value })}
					placeholder="What they will do, who they work with and what you look for"
				/>
			</FormField>
			<div className="grid gap-5 sm:grid-cols-2">
				<FormField
					id={idOf("applyUrl")}
					label="Link to apply"
					problem={problemOf("applyUrl")}
				>
					<Input
						{...text("applyUrl")}
						inputMode="url"
						onChange={(event) => change({ applyUrl: event.target.value })}
						placeholder="https://"
						spellCheck={false}
					/>
				</FormField>
				<FormField
					hint="Shown to everyone on the job page."
					id={idOf("applyEmail")}
					label="Or an email to apply"
					problem={problemOf("applyEmail")}
				>
					<Input
						{...text("applyEmail")}
						autoCapitalize="none"
						inputMode="email"
						onChange={(event) => change({ applyEmail: event.target.value })}
						spellCheck={false}
					/>
				</FormField>
			</div>
			<CredenzaFooter>
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
				<Button disabled={saving} type="submit">
					{job ? "Save changes" : "Post job"}
				</Button>
			</CredenzaFooter>
		</form>
	);
}

/** The form to post or edit a job: a dialog, a bottom drawer on phones. */
export function JobFormDialog({
	open,
	...form
}: JobFormProps & { open: boolean }) {
	return (
		<Credenza
			onOpenChange={(next) => {
				if (!next) {
					form.onCancel();
				}
			}}
			open={open}
		>
			<CredenzaContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
				<CredenzaHeader>
					<CredenzaTitle>{form.job ? "Edit job" : "Post a job"}</CredenzaTitle>
					<CredenzaDescription>
						{form.job
							? "Changes show on the job page at once."
							: "It goes on the public job board with your team's name and logo."}
					</CredenzaDescription>
				</CredenzaHeader>
				<JobForm {...form} key={form.job?.id ?? "new"} />
			</CredenzaContent>
		</Credenza>
	);
}
