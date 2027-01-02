"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { closesSearch } from "@updatenight/ui/components/search-dialog";
import { useRef, useState } from "react";
import {
	isFound,
	SHORTCUT_IDS,
	type ShortcutId,
	shortcutOf,
} from "@/src/lib/shortcuts/list";
import { ShortcutKeys } from "./shortcut-keys";

const GROUPS = [...new Set(SHORTCUT_IDS.map((id) => shortcutOf(id).group))];

function Group({ ids, name }: { ids: readonly ShortcutId[]; name: string }) {
	return (
		<section aria-label={name} className="break-inside-avoid pb-5">
			<h3 className="pb-1 font-medium text-[13px] text-foreground/60 leading-5">
				{name}
			</h3>
			<ul>
				{ids.map((id) => (
					<li
						className="flex min-h-9 items-center justify-between gap-4 py-1 text-[14px] leading-5"
						data-shortcut-line={id}
						key={id}
					>
						{shortcutOf(id).label}
						<ShortcutKeys id={id} />
					</li>
				))}
			</ul>
		</section>
	);
}

/**
 * The list behind "?": every shortcut that works on the page it was opened
 * from, and no other. `ids` is what works there.
 */
export function ShortcutsDialog({
	ids,
	onOpenChange,
	open,
}: {
	ids: readonly ShortcutId[];
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const [query, setQuery] = useState("");
	const list = useRef<HTMLDivElement>(null);
	// The list keeps its height while a search makes it shorter, so that the
	// window does not jump under the words.
	const [height, setHeight] = useState<number>();
	const found = ids.filter((id) => isFound(id, query));

	function change(next: boolean) {
		onOpenChange(next);
		if (!next) {
			setQuery("");
			setHeight(undefined);
		}
	}

	return (
		<Credenza onOpenChange={change} open={open}>
			<CredenzaContent
				className="max-h-[calc(100svh-2rem)] grid-rows-[auto_auto_minmax(0,1fr)] gap-4 sm:max-w-3xl"
				onKeyDown={(event) => {
					if (closesSearch(event)) {
						// Else the entry under this window would close with it.
						event.preventDefault();
						change(false);
					}
				}}
			>
				<CredenzaHeader>
					<CredenzaTitle className="pr-10 text-[20px] tracking-[-0.015em]">
						Keyboard shortcuts
					</CredenzaTitle>
					<CredenzaDescription>
						What works on this page. Press ? to see the list again.
					</CredenzaDescription>
				</CredenzaHeader>
				<Input
					aria-label="Find a shortcut"
					onChange={(event) => {
						setHeight((held) => held ?? list.current?.offsetHeight);
						setQuery(event.target.value);
					}}
					placeholder="Find a shortcut"
					type="search"
					value={query}
				/>
				<div
					className="min-h-0 sm:-mr-3 sm:overflow-y-auto sm:pr-3"
					ref={list}
					style={{ minHeight: height }}
				>
					{found.length > 0 ? (
						<div className="gap-x-10 sm:columns-2">
							{GROUPS.map((name) => {
								const own = found.filter((id) => shortcutOf(id).group === name);
								return (
									own.length > 0 && <Group ids={own} key={name} name={name} />
								);
							})}
						</div>
					) : (
						<p className="py-6 text-[14px] text-foreground/60" role="status">
							No shortcut for "{query.trim()}".
						</p>
					)}
				</div>
			</CredenzaContent>
		</Credenza>
	);
}
