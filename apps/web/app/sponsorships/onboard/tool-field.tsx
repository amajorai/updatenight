"use client";

import { Checkbox } from "@updatenight/ui/components/checkbox";
import { Label } from "@updatenight/ui/components/label";
import {
	type ToolChoice,
	ToolCombobox,
	type ToolSearch,
} from "@updatenight/ui/components/tool-combobox";
import { useCallback } from "react";
import { findTools } from "@/src/lib/tool-search";
import { type SponsorSetup, toolHint } from "./setup";

/** The id of the field, so the form can bring the sponsor back to it. */
export const TOOL_FIELD_ID = "tool";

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
	const search = useCallback<ToolSearch>(
		(q, signal) => findTools(setup.kind, q, signal),
		[setup.kind]
	);

	return (
		<div className="space-y-1.5">
			<Label
				className="font-medium text-foreground text-sm"
				htmlFor={TOOL_FIELD_ID}
			>
				Your tool on Update Night <span className="text-destructive">*</span>
			</Label>
			<ToolCombobox
				describedBy={`${TOOL_FIELD_ID}-hint${error ? ` ${TOOL_FIELD_ID}-error` : ""}`}
				id={TOOL_FIELD_ID}
				invalid={Boolean(error)}
				onPick={onPick}
				search={search}
				tool={tool}
			/>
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
