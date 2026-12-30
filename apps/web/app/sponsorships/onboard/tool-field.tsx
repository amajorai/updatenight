"use client";

import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
} from "@updatenight/ui/components/combobox";
import { Label } from "@updatenight/ui/components/label";
import { useEffect, useMemo, useState } from "react";
import { apiBase } from "@/src/lib/api-base";
import { refusedText } from "@/src/lib/sponsor-checkout";
import {
	SEARCH_MIN_LETTERS,
	type SponsorSetup,
	searchTools,
	type ToolChoice,
	toolHint,
} from "./setup";

/** Typing this long without a key starts the search. */
const DEBOUNCE_MS = 300;
/** The id of the field, so the form can bring the sponsor back to it. */
export const TOOL_FIELD_ID = "tool";

const NO_TOOLS: ToolChoice[] = [];

interface Found {
	error: string | null;
	/** The words these results are for. */
	q: string;
	tools: ToolChoice[];
}

/** The search behind the field: one request after a pause, the last one wins. */
function useToolSearch(text: string, kind: string | null) {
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
			searchTools({ base: apiBase(), kind, q, signal })
				.then((tools) => ({ error: null, q, tools }))
				.catch((error: unknown) => ({
					error: refusedText(error, "The search did not work. Try again."),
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
	}, [active, kind, q]);

	// Results of other words are not shown: a sponsor could pick the wrong one.
	return { active, found: active && found?.q === q ? found : null };
}

function emptyText(active: boolean, found: Found | null): string {
	if (!active) {
		return "Type the name of your tool.";
	}
	if (!found) {
		return "Searching…";
	}
	return found.error ?? "Nothing found with this name.";
}

const sameTool = (a: ToolChoice, b: ToolChoice) => a.id === b.id;
const toolName = (tool: ToolChoice) => tool.name;

/** Asks which entry of the catalog the place is for. */
export function ToolField({
	error,
	notListed,
	onNotListed,
	onPick,
	setup,
	tool,
}: {
	error: string | null;
	notListed: boolean;
	onNotListed: (notListed: boolean) => void;
	onPick: (tool: ToolChoice | null) => void;
	setup: SponsorSetup;
	tool: ToolChoice | null;
}) {
	const [text, setText] = useState("");
	const { active, found } = useToolSearch(text, setup.kind);
	const picked = useMemo(() => (tool ? [tool] : NO_TOOLS), [tool]);

	return (
		<div className="space-y-1.5">
			<Label
				className="font-medium text-foreground text-sm"
				htmlFor={TOOL_FIELD_ID}
			>
				Your tool on Update Night <span className="text-destructive">*</span>
			</Label>
			<Combobox<ToolChoice>
				autoHighlight
				filter={null}
				isItemEqualToValue={sameTool}
				items={active ? (found?.tools ?? NO_TOOLS) : picked}
				itemToStringLabel={toolName}
				onInputValueChange={(value, { reason }) => {
					// Only what the sponsor types is searched. The field also writes
					// into itself: the name of the picked tool, or nothing when it
					// closes without a pick.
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
					aria-describedby={`${TOOL_FIELD_ID}-hint${error ? ` ${TOOL_FIELD_ID}-error` : ""}`}
					aria-invalid={error ? true : undefined}
					aria-required
					className="w-full"
					id={TOOL_FIELD_ID}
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
			<p className="text-muted-foreground text-xs" id={`${TOOL_FIELD_ID}-hint`}>
				{toolHint(setup)}
			</p>
			{error && (
				<p
					className="text-destructive text-sm"
					id={`${TOOL_FIELD_ID}-error`}
					role="alert"
				>
					{error}
				</p>
			)}
			{!(tool || setup.entry) && (
				<>
					<label
						className="flex cursor-pointer items-center gap-2.5 py-1 text-sm"
						htmlFor="notListed"
					>
						<Checkbox
							checked={notListed}
							id="notListed"
							onCheckedChange={onNotListed}
						/>
						My tool is not on Update Night yet
					</label>
					{notListed && (
						<p className="text-muted-foreground text-xs">
							Write to hello@updatenight.com and we add it. Your place shows
							nothing until you open this link again and pick your tool.
						</p>
					)}
				</>
			)}
		</div>
	);
}
