"use client";

import type { TwoStepStatus } from "@updatenight/config/two-step";
import { PANEL } from "@/src/components/gallery/gallery-classes";
import { sendConfirm } from "@/src/lib/two-step/api";
import { TwoStepConfirmForm } from "./two-step-confirm-form";
import { TwoStepMethods } from "./two-step-methods";

/**
 * What the two-step page asks for: a confirmation when the account has a
 * second step that this sign-in did not use yet, otherwise to set one up.
 * Both lead on to `next`.
 */
export function TwoStepSetup({
	initial,
	next,
}: {
	initial: TwoStepStatus | null;
	next: string;
}) {
	return (
		<div className={PANEL}>
			{initial?.state === "confirm" ? (
				<div className="max-w-sm">
					<TwoStepConfirmForm
						methods={initial.methods}
						onAnswer={async (answer) => {
							await sendConfirm(answer);
							window.location.assign(next);
						}}
					/>
				</div>
			) : (
				<TwoStepMethods initial={initial} next={next} />
			)}
		</div>
	);
}
