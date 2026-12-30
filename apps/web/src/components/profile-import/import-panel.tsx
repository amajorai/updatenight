"use client";

import type { PublicBuilderProfile } from "@updatenight/types";
import { useEffect, useRef } from "react";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import type { ProfileInput } from "@/src/lib/person-page";
import { ImportReview } from "./import-review";
import { ImportSources } from "./import-sources";
import { useProfileImport } from "./use-profile-import";

/** The import inside the owner's Edit profile sheet. */
export function ImportPanel({
	getBase,
	onEdit,
	onPartlySaved,
	onSaved,
	profile,
}: {
	getBase: () => ProfileInput;
	/** Back to the form, with what was typed in it. */
	onEdit: () => void;
	/** The profile is saved, and projects that are not yet wait here. */
	onPartlySaved: (saved: PublicBuilderProfile) => void;
	onSaved: (saved: PublicBuilderProfile) => void;
	profile: PublicBuilderProfile | null;
}) {
	const panel = useRef<HTMLDivElement>(null);
	const profileImport = useProfileImport({ getBase, profile });
	const { count, saving } = profileImport;

	// The button that opened it is gone, so the focus moves here. The panel is
	// taller than a phone's sheet: scrolling to it would hide its first source.
	useEffect(() => panel.current?.focus({ preventScroll: true }), []);

	async function save() {
		const result = await profileImport.save();
		if (result?.complete) {
			onSaved(result.profile);
		} else if (result) {
			onPartlySaved(result.profile);
		}
	}

	return (
		<div className="space-y-6 outline-none" ref={panel} tabIndex={-1}>
			<ImportSources profileImport={profileImport} />
			<ImportReview profileImport={profileImport} />
			<div className="flex justify-end gap-2">
				<button className={SECONDARY_ACTION} onClick={onEdit} type="button">
					Edit by hand
				</button>
				<button
					className={PRIMARY_ACTION}
					disabled={saving || count === 0}
					onClick={save}
					type="button"
				>
					{saving ? "Saving..." : "Save selected"}
				</button>
			</div>
		</div>
	);
}
