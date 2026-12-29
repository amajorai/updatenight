"use client";

import {
	normalizeTodoText,
	TODO_MAX_LENGTH,
	type TodoProject,
} from "@updatenight/types/todos";
import { Input } from "@updatenight/ui/components/input";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { type FormEvent, useState } from "react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
	PANEL_FIELD,
} from "@/src/components/gallery/gallery-classes";

export interface TodoValues {
	projectId: string | null;
	text: string;
}

/**
 * The words of a todo and the project it belongs to, for a new one and for a
 * change. An item from GitHub keeps its title, so only its project shows.
 */
export function TodoForm({
	initial,
	onCancel,
	onSubmit,
	projectOnly = false,
	projects,
	submitLabel,
}: {
	initial?: { project: TodoProject | null; text: string };
	onCancel?: () => void;
	/** True when it was saved: an add form is then empty again. */
	onSubmit: (values: TodoValues) => Promise<boolean>;
	projectOnly?: boolean;
	projects: TodoProject[];
	submitLabel: string;
}) {
	const [text, setText] = useState(initial?.text ?? "");
	const [projectId, setProjectId] = useState(initial?.project?.id ?? "");
	const [saving, setSaving] = useState(false);

	// The project it has may be older than the ones the picker offers.
	const linked = initial?.project;
	const choices =
		linked && !projects.some(({ id }) => id === linked.id)
			? [linked, ...projects]
			: projects;

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (saving || !(projectOnly || normalizeTodoText(text))) {
			return;
		}
		setSaving(true);
		const saved = await onSubmit({
			projectId: projectId || null,
			text: normalizeTodoText(text),
		});
		setSaving(false);
		if (saved && !initial) {
			setText("");
		}
	}

	return (
		<form className="flex flex-col gap-2 sm:flex-row" onSubmit={submit}>
			{!projectOnly && (
				<Input
					aria-label={initial ? "Todo" : "New todo"}
					autoComplete="off"
					autoFocus={Boolean(initial)}
					className={`${PANEL_FIELD} sm:flex-1`}
					maxLength={TODO_MAX_LENGTH}
					onChange={(event) => setText(event.target.value)}
					placeholder="What will you do next?"
					value={text}
				/>
			)}
			{choices.length > 0 && (
				<NativeSelect
					aria-label="Project"
					className="w-full rounded-3xl bg-background sm:w-44"
					onChange={(event) => setProjectId(event.target.value)}
					value={projectId}
				>
					<NativeSelectOption value="">No project</NativeSelectOption>
					{choices.map((project) => (
						<NativeSelectOption key={project.id} value={project.id}>
							{project.title}
						</NativeSelectOption>
					))}
				</NativeSelect>
			)}
			<div className="flex gap-2">
				<button
					className={`${PANEL_ACTION_SOLID} h-10 flex-1`}
					disabled={saving || !(projectOnly || normalizeTodoText(text))}
					type="submit"
				>
					{saving ? "Saving" : submitLabel}
				</button>
				{onCancel && (
					<button
						className={`${PANEL_ACTION} h-10 flex-1`}
						disabled={saving}
						onClick={onCancel}
						type="button"
					>
						Cancel
					</button>
				)}
			</div>
		</form>
	);
}
