import type { MentionPerson } from "@updatenight/types";
import { UserAvatar } from "@updatenight/ui/components/user-avatar";
import { cn } from "@updatenight/ui/lib/utils";
import type { MouseEvent } from "react";

/** Keeps the cursor in the editor while something here is pressed. */
export function keepFocus(event: MouseEvent): void {
	event.preventDefault();
}

/** Who someone is, in a few words. */
function hintOf(person: MentionPerson): string {
	if (person.hint) {
		return person.hint;
	}
	return person.accountType === "employer"
		? "Hiring on Update Night"
		: "Builder on Update Night";
}

export const optionId = (listId: string, handle: string) =>
	`${listId}-${handle}`;

function PersonRow({
	active,
	id,
	onHover,
	onPick,
	person,
}: {
	active: boolean;
	id: string;
	onHover: () => void;
	onPick: () => void;
	person: MentionPerson;
}) {
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the editor keeps the focus and takes the arrow keys, Enter and Tab for the list
		<div
			aria-selected={active}
			className={cn(
				"flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2",
				active && "bg-foreground/[0.06] dark:bg-foreground/10"
			)}
			id={id}
			onClick={onPick}
			onMouseDown={keepFocus}
			onMouseMove={active ? undefined : onHover}
			role="option"
			tabIndex={-1}
		>
			<UserAvatar
				className="size-9 shrink-0"
				image={person.image}
				name={person.displayName}
			/>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 items-baseline gap-1.5">
					<span className="truncate font-semibold text-[14px] text-foreground">
						{person.displayName}
					</span>
					<span className="min-w-8 shrink-[9999] truncate text-[13px] text-foreground/60">
						@{person.handle}
					</span>
				</div>
				<p className="truncate text-[12.5px] text-foreground/60">
					{person.followed && (
						<span className="font-medium text-foreground/75">Following · </span>
					)}
					{hintOf(person)}
				</p>
			</div>
		</div>
	);
}

function WaitingRow() {
	return (
		<div
			aria-busy="true"
			className="flex animate-pulse items-center gap-2.5 px-2.5 py-2 motion-reduce:animate-none"
		>
			<div className="size-9 rounded-full bg-frame" />
			<div className="flex-1 space-y-1.5">
				<div className="h-3 w-28 rounded-full bg-frame" />
				<div className="h-2.5 w-40 rounded-full bg-frame" />
			</div>
		</div>
	);
}

/** The people of the @ list, or a few words when there are none. */
export function MentionList({
	activeHandle,
	id,
	maxHeight,
	note,
	onHover,
	onPick,
	people,
	waiting,
	wide,
}: {
	activeHandle: string | undefined;
	id: string;
	maxHeight: number;
	/** Shown when there is no one to list. */
	note: string;
	onHover: (index: number) => void;
	onPick: (person: MentionPerson) => void;
	people: MentionPerson[];
	waiting: boolean;
	/** As wide as the screen, on a phone. */
	wide: boolean;
}) {
	const none = people.length === 0;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a select cannot sit at the cursor of an editor
		<div
			aria-label="People to mention"
			className={cn(
				"overflow-y-auto overscroll-contain rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-lg ring-1 ring-foreground/5 dark:ring-foreground/10",
				!wide && "w-72"
			)}
			id={id}
			onMouseDown={keepFocus}
			role="listbox"
			style={{ maxHeight }}
			tabIndex={-1}
		>
			{none && waiting && <WaitingRow />}
			{none && !waiting && (
				<p className="px-2.5 py-2 text-[13px] text-foreground/60">{note}</p>
			)}
			{people.map((person, index) => (
				<PersonRow
					active={person.handle === activeHandle}
					id={optionId(id, person.handle)}
					key={person.handle}
					onHover={() => onHover(index)}
					onPick={() => onPick(person)}
					person={person}
				/>
			))}
		</div>
	);
}
