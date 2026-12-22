import type { TwoStepStatus } from "@updatenight/config/two-step";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { TwoStepMethods } from "./two-step-methods";

/** "Two-step sign-in" on the Account page. */
export function TwoStepSettings({
	initial,
}: {
	/** Null when it could not be read: the panel then asks again itself. */
	initial: TwoStepStatus | null;
}) {
	return (
		<section aria-labelledby="account-two-step-title" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-two-step-title">
				Two-step sign-in
			</h2>
			<p className="mb-5 text-[14px] text-muted-foreground">
				{initial?.staff
					? "The admin pages ask for one of these after you sign in."
					: "An authenticator app adds a code to signing in with your password. Any of these also protects changes to your sign-in."}
			</p>
			<TwoStepMethods initial={initial} />
		</section>
	);
}
