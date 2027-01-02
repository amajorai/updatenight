"use client";

import type { Ref } from "react";
import { StepActions } from "@/src/components/onboarding/step-actions";
import { ImportReview } from "@/src/components/profile-import/import-review";
import { ImportSources } from "@/src/components/profile-import/import-sources";
import { useProfileImport } from "@/src/components/profile-import/use-profile-import";
import { profileInput } from "@/src/lib/person-page";
import {
	IMPORT_STEP_COPY,
	newProfileInput,
	type OnboardingImporter,
} from "@/src/lib/profile-import";
import { STEP_LEAD, STEP_TITLE } from "./step-classes";

/**
 * The optional last step, for members: fill the profile from GitHub or a
 * link. Skip leaves without saving, and the main button saves what is
 * chosen, then opens the feed, or the page they came from.
 */
export function ImportStep({
	goesBack = false,
	heading,
	importer: { defaultHandle, defaultName, profile },
	leaving,
	onDone,
}: {
	/** They came from a page, and go back to it. */
	goesBack?: boolean;
	heading: Ref<HTMLHeadingElement>;
	importer: OnboardingImporter;
	leaving: boolean;
	onDone: () => void;
}) {
	const profileImport = useProfileImport({
		getBase: () =>
			profile
				? profileInput(profile)
				: newProfileInput(defaultHandle, defaultName),
		profile,
	});
	const { count, saving } = profileImport;

	async function onContinue() {
		if (count === 0) {
			onDone();
			return;
		}
		const result = await profileImport.save();
		if (result?.complete) {
			onDone();
		}
	}

	let label = goesBack ? "Finish" : "Show my feed";
	if (saving) {
		label = "Saving...";
	} else if (count > 0) {
		label = goesBack ? "Save and finish" : "Save and show my feed";
	}

	return (
		<>
			<div className="un-arrive mt-6">
				<h1 className={STEP_TITLE} ref={heading} tabIndex={-1}>
					{IMPORT_STEP_COPY.title}
				</h1>
				<p className={STEP_LEAD}>{IMPORT_STEP_COPY.lead}</p>
				<div className="mt-6 space-y-6">
					<ImportSources profileImport={profileImport} />
					<ImportReview profileImport={profileImport} />
				</div>
			</div>
			<StepActions
				count={count}
				disabled={saving || leaving}
				label={label}
				last
				onContinue={onContinue}
				onSkip={onDone}
			/>
		</>
	);
}
