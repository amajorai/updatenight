"use client";

import { GithubMark } from "@updatenight/icons/github";
import {
	TODO_MAX_LENGTH,
	type TodoEntry,
	type TodoProject,
} from "@updatenight/types/todos";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerShortcut,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { EditableText, useEditable } from "@updatenight/ui/components/editable";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import {
	Circle,
	CircleCheck,
	Flag,
	MoreHorizontal,
	Pencil,
	TextCursorInput,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CARD_MENU_TRIGGER } from "@/src/components/card-feedback/card-feedback";
import { ReportDialog } from "@/src/components/card-feedback/report-dialog";
import { QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { TodoForm, type TodoValues } from "./todo-form";

const GITHUB_KIND = {
	issue: "Closed issue",
	"pull-request": "Merged pull request",
} as const;

export interface TodoRowActions {
	onChange: (
		todo: TodoEntry,
		change: Partial<TodoValues> & { done?: boolean }
	) => Promise<boolean>;
	onDelete: (todo: TodoEntry) => void;
	onReported: (todo: TodoEntry) => void;
}

/** What the item is, at the start of its row: a tick box for its owner. */
function TodoMark({
	busy,
	onTick,
	own,
	todo,
}: {
	busy: boolean;
	onTick: (done: boolean) => void;
	own: boolean;
	todo: TodoEntry;
}) {
	const done = todo.doneAt !== null;
	if (todo.github) {
		return (
			<GithubMark
				aria-hidden="true"
				className="mt-1 size-4 shrink-0 text-foreground/45"
			/>
		);
	}
	if (own) {
		return (
			<Checkbox
				aria-label={done ? `Reopen: ${todo.text}` : `Finish: ${todo.text}`}
				checked={done}
				className="mt-1 size-[18px]"
				disabled={busy}
				onCheckedChange={(checked) => onTick(checked)}
			/>
		);
	}
	const Icon = done ? CircleCheck : Circle;
	return (
		<Icon
			aria-hidden="true"
			className="mt-1 size-4 shrink-0 text-foreground/40"
		/>
	);
}

/** Where the item belongs: its project, and its issue or pull request. */
function TodoLinks({ todo }: { todo: TodoEntry }) {
	if (!(todo.project || todo.github)) {
		return null;
	}
	return (
		<div className="mt-0.5 flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
			{todo.project && (
				<Link
					className={`${QUIET_LINK} min-w-0`}
					href={`/projects/${todo.project.id}`}
				>
					<span className="truncate">{todo.project.title}</span>
				</Link>
			)}
			{todo.github && (
				<a
					className={`${QUIET_LINK} min-w-0`}
					href={todo.github.url}
					rel="noopener noreferrer"
					target="_blank"
				>
					<span className="truncate">
						{GITHUB_KIND[todo.github.kind]} in {todo.github.repo}
					</span>
				</a>
			)}
		</div>
	);
}

/** One item of the list, with its menu: change and delete, or report. */
export function TodoRow({
	actions,
	own,
	projects,
	todo,
}: {
	actions: TodoRowActions;
	own: boolean;
	projects: TodoProject[];
	todo: TodoEntry;
}) {
	const [editing, setEditing] = useState(false);
	const [busy, setBusy] = useState(false);
	const [reporting, setReporting] = useState(false);
	const [everReported, setEverReported] = useState(false);
	const imported = todo.github !== null;
	// An imported item has only its project to change.
	const canEdit = !imported || projects.length > 0 || todo.project !== null;

	const phone = useIsPhone();
	const name = useEditable({
		label: "Todo",
		maxLength: TODO_MAX_LENGTH,
		onSave: (text) => actions.onChange(todo, { text }),
		value: todo.text,
	});
	// On GitHub's items the title is GitHub's. On a phone the menu starts it,
	// so a tap while scrolling does not.
	const renames = own && !imported;
	const clicks = name.editing || (renames && !phone);

	async function tick(done: boolean) {
		setBusy(true);
		await actions.onChange(todo, { done });
		setBusy(false);
	}

	async function save({ projectId, text }: TodoValues) {
		const saved = await actions.onChange(
			todo,
			imported ? { projectId } : { projectId, text }
		);
		if (saved) {
			setEditing(false);
		}
		return saved;
	}

	if (editing) {
		return (
			<li className="rounded-2xl bg-frame p-3">
				{imported && (
					<p className="mb-2 break-words px-1 text-[14.5px] text-foreground/75">
						{todo.text}
					</p>
				)}
				<TodoForm
					initial={todo}
					onCancel={() => setEditing(false)}
					onSubmit={save}
					projectOnly={imported}
					projects={projects}
					submitLabel="Save"
				/>
			</li>
		);
	}

	return (
		<li
			className="flex items-start gap-3 py-2"
			data-hold-menu={name.editing ? undefined : ""}
		>
			<TodoMark busy={busy} onTick={tick} own={own} todo={todo} />
			<div className="min-w-0 flex-1">
				<div
					className={`break-words text-[15px] leading-relaxed ${
						todo.doneAt ? "text-foreground/60" : "text-foreground/85"
					}`}
				>
					{clicks ? <EditableText edit={name} multiline /> : name.shown}
				</div>
				<TodoLinks todo={todo} />
			</div>
			<DropDrawer>
				<DropDrawerTrigger
					aria-label={`More for ${todo.text}`}
					className={`${CARD_MENU_TRIGGER} -mr-1.5`}
					data-hold-trigger=""
				>
					<MoreHorizontal aria-hidden="true" className="size-4" />
				</DropDrawerTrigger>
				<DropDrawerContent align="end" className="w-52">
					{renames && (
						<DropDrawerItem afterClose={name.start}>
							<TextCursorInput aria-hidden="true" />
							Rename
							<DropDrawerShortcut>F2</DropDrawerShortcut>
						</DropDrawerItem>
					)}
					{own && canEdit && (
						<DropDrawerItem afterClose={() => setEditing(true)}>
							<Pencil aria-hidden="true" />
							{imported ? "Change project" : "Edit todo"}
						</DropDrawerItem>
					)}
					{own ? (
						<DropDrawerItem
							afterClose={() => actions.onDelete(todo)}
							variant="destructive"
						>
							<Trash2 aria-hidden="true" />
							{imported ? "Remove from list" : "Delete todo"}
						</DropDrawerItem>
					) : (
						<DropDrawerItem
							afterClose={() => setReporting(true)}
							onClick={() => setEverReported(true)}
							variant="destructive"
						>
							<Flag aria-hidden="true" />
							Report todo
						</DropDrawerItem>
					)}
				</DropDrawerContent>
			</DropDrawer>
			{everReported && (
				<ReportDialog
					onOpenChange={setReporting}
					onReported={() => actions.onReported(todo)}
					open={reporting}
					target={{ noun: "todo", targetId: todo.id, targetType: "todo" }}
				/>
			)}
		</li>
	);
}
