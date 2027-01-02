"use client";

import {
	isSponsorKind,
	SPONSOR_KIND_LABELS,
} from "@updatenight/config/sponsor-plans";
import { AdminFormDialog } from "@updatenight/ui/components/admin/admin-form-dialog";
import type { SponsorshipRow } from "@updatenight/ui/components/admin/sponsorships/sponsorships-columns";
import { Button } from "@updatenight/ui/components/button";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import { Label } from "@updatenight/ui/components/label";
import {
	type ToolChoice,
	ToolCombobox,
	type ToolSearch,
} from "@updatenight/ui/components/tool-combobox";
import { useCallback, useState } from "react";

const FIELD_ID = "link-tool";

/** Finds published entries, only of `kind` where the place is for one kind. */
export type FindTools = (
	kind: string | null,
	...search: Parameters<ToolSearch>
) => ReturnType<ToolSearch>;

interface LinkToolProps {
	findTools: FindTools;
	onClose: () => void;
	/** Saves the pick and resolves to whether it was accepted. */
	onLink: (row: SponsorshipRow, tool: ToolChoice) => Promise<boolean>;
}

function linkedTool({ entryId, entryName }: SponsorshipRow): ToolChoice | null {
	return entryId && entryName ? { id: entryId, name: entryName } : null;
}

function LinkToolForm({
	findTools,
	onClose,
	onLink,
	row,
}: LinkToolProps & { row: SponsorshipRow }) {
	const [tool, setTool] = useState(() => linkedTool(row));
	const [saving, setSaving] = useState(false);
	const kind = row.kind ?? null;
	const search = useCallback<ToolSearch>(
		(q, signal) => findTools(kind, q, signal),
		[findTools, kind]
	);

	async function save(event: React.FormEvent) {
		event.preventDefault();
		if (!tool) {
			return;
		}
		setSaving(true);
		const linked = await onLink(row, tool);
		setSaving(false);
		if (linked) {
			onClose();
		}
	}

	return (
		<form className="space-y-4" onSubmit={save}>
			<div className="space-y-1.5">
				<Label htmlFor={FIELD_ID}>Tool</Label>
				<ToolCombobox
					describedBy={isSponsorKind(kind) ? `${FIELD_ID}-hint` : undefined}
					id={FIELD_ID}
					onPick={setTool}
					search={search}
					tool={tool}
				/>
				{isSponsorKind(kind) && (
					<p className="text-muted-foreground text-xs" id={`${FIELD_ID}-hint`}>
						Only entries of “{SPONSOR_KIND_LABELS[kind]}”, the list this place
						is in.
					</p>
				)}
			</div>
			<CredenzaFooter>
				<Button onClick={onClose} type="button" variant="ghost">
					Cancel
				</Button>
				<Button
					disabled={saving || !tool || tool.id === row.entryId}
					type="submit"
				>
					{saving ? "Linking…" : "Link tool"}
				</Button>
			</CredenzaFooter>
		</form>
	);
}

/** Picks the tool a sponsor's place shows. */
export function LinkToolDialog({
	row,
	...form
}: LinkToolProps & { row: SponsorshipRow | null }) {
	return (
		<AdminFormDialog
			onClose={form.onClose}
			open={row !== null}
			title={`Tool of ${row?.companyName || "this sponsor"}`}
		>
			{row && <LinkToolForm key={row._id} row={row} {...form} />}
		</AdminFormDialog>
	);
}
