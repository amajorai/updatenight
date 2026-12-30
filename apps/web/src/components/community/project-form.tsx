"use client";

import { Plus } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiPost } from "@/src/lib/api";
import { ApiError, problemText } from "@/src/lib/api-error";
import { linkProblem, listProblem } from "@/src/lib/form-values";
import {
	PROJECT_TAGS,
	ProjectFormFields,
	readProjectForm,
} from "./portfolio-project-fields";

/** Adds a project to the owner's page. It needs a public profile. */
export function ProjectForm({ onAdded }: { onAdded: () => void }) {
	const [saving, setSaving] = useState(false);

	async function add(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving) {
			return;
		}
		const form = event.currentTarget;
		const payload = readProjectForm(new FormData(form));
		const problem =
			listProblem(payload.tags, PROJECT_TAGS) ??
			linkProblem(payload.demoUrl, "live project link") ??
			linkProblem(payload.sourceUrl, "source code link");
		if (problem) {
			toast.error(problem);
			return;
		}

		setSaving(true);
		try {
			await apiPost<{ id: string }>("/api/community/projects", payload);
			form.reset();
			toast.success("Project added to your page");
			onAdded();
		} catch (error) {
			toast.error(
				error instanceof ApiError && error.status === 409
					? "Make your profile public before adding work."
					: problemText(error, "Could not add the project. Try again.")
			);
		} finally {
			setSaving(false);
		}
	}

	return (
		<form className="space-y-5" onSubmit={add}>
			<ProjectFormFields />
			<div className="flex justify-end">
				<button className={PRIMARY_ACTION} disabled={saving} type="submit">
					<Plus aria-hidden="true" className="size-4" />
					{saving ? "Adding..." : "Add project"}
				</button>
			</div>
		</form>
	);
}
