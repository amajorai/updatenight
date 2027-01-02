"use client";

import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from "@updatenight/ui/components/combobox";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import { useEffect, useMemo, useState } from "react";

/** An entry of the catalog as the field shows it. */
export interface ToolChoice {
	/** Its library or its tagline, to tell two entries of one name apart. */
	detail?: string;
	id: string;
	name: string;
}

/** Published entries by name. What it throws is shown to the visitor. */
export type ToolSearch = (
	q: string,
	signal: AbortSignal
) => Promise<ToolChoice[]>;

/** From this many letters on, the field searches. */
const SEARCH_MIN_LETTERS = 2;
/** Typing this long without a key starts the search. */
const DEBOUNCE_MS = 300;

const NO_TOOLS: ToolChoice[] = [];

interface Found {
	error: string | null;
	/** The words these results are for. */
	q: string;
	tools: ToolChoice[];
}

/** The search behind the field: one request after a pause, the last one wins. */
function useToolSearch(text: string, search: ToolSearch) {
	const q = text.trim();
	const active = q.length >= SEARCH_MIN_LETTERS;
	const [found, setFound] = useState<Found | null>(null);

	useEffect(() => {
		if (!active) {
			return;
		}
		const controller = new AbortController();
		const { signal } = controller;
		const timer = window.setTimeout(() => {
			search(q, signal)
				.then((tools) => ({ error: null, q, tools }))
				.catch((error: unknown) => ({
					error: errorMessage(error, "The search did not work. Try again."),
					q,
					tools: NO_TOOLS,
				}))
				.then((next) => {
					if (!signal.aborted) {
						setFound(next);
					}
				});
		}, DEBOUNCE_MS);
		return () => {
			window.clearTimeout(timer);
			controller.abort();
		};
	}, [active, q, search]);

	// Results of other words are not shown: one could pick the wrong tool.
	return { active, found: active && found?.q === q ? found : null };
}

function emptyText(active: boolean, found: Found | null): string {
	if (!active) {
		return "Type the name of the tool.";
	}
	if (!found) {
		return "Searching…";
	}
	return found.error ?? "Nothing found with this name.";
}

const sameTool = (a: ToolChoice, b: ToolChoice) => a.id === b.id;
const toolName = (tool: ToolChoice) => tool.name;

/**
 * A field that finds an entry of the catalog by its name. `search` must keep
 * its identity between renders. The label comes from outside, by `id`.
 */
export function ToolCombobox({
	describedBy,
	id,
	invalid,
	onPick,
	search,
	tool,
}: {
	describedBy?: string;
	id: string;
	invalid?: boolean;
	onPick: (tool: ToolChoice | null) => void;
	search: ToolSearch;
	tool: ToolChoice | null;
}) {
	const [text, setText] = useState("");
	const { active, found } = useToolSearch(text, search);
	const picked = useMemo(() => (tool ? [tool] : NO_TOOLS), [tool]);

	return (
		<Combobox<ToolChoice>
			autoHighlight
			filter={null}
			isItemEqualToValue={sameTool}
			items={active ? (found?.tools ?? NO_TOOLS) : picked}
			itemToStringLabel={toolName}
			onInputValueChange={(value, { reason }) => {
				// Only what somebody types is searched. The field also writes into
				// itself: the name of the picked tool, or nothing when it closes
				// without a pick.
				if (reason === "input-change") {
					setText(value);
				} else if (reason !== "item-press") {
					setText("");
				}
			}}
			onValueChange={onPick}
			value={tool}
		>
			<ComboboxInput
				aria-describedby={describedBy}
				aria-invalid={invalid || undefined}
				aria-required
				className="w-full"
				id={id}
				placeholder="Start typing its name"
				showTrigger={false}
			/>
			<ComboboxContent>
				<ComboboxEmpty className="px-3">
					{emptyText(active, found)}
				</ComboboxEmpty>
				<ComboboxList>
					{(item: ToolChoice) => (
						<ComboboxItem key={item.id} value={item}>
							<span className="min-w-0">
								<span className="block truncate">{item.name}</span>
								{item.detail && (
									<span className="block truncate font-normal text-muted-foreground text-xs">
										{item.detail}
									</span>
								)}
							</span>
						</ComboboxItem>
					)}
				</ComboboxList>
			</ComboboxContent>
		</Combobox>
	);
}
