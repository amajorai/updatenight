import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { TwoStepHere } from "@/src/components/two-step/two-step-here";
import {
	TWO_STEP_TITLE,
	twoStepSubtitle,
} from "@/src/components/two-step/two-step-words";
import { NoAdminAccess } from "./no-access";
import {
	adminSession,
	askedAdminPage,
	hasAdminRole,
	pendingTwoStep,
} from "./viewer";

/**
 * What an admin page shows in its place while the second step is missing or
 * has to be confirmed. The address stays the same, so the page the admin
 * wanted opens as soon as that is done.
 *
 * The layout does not run again on a move between two admin pages, so a
 * session that ended in the meantime leads to the sign-in here, and an
 * account that lost the role sees the notice.
 */
export async function AdminGate() {
	if (!(await adminSession())?.user) {
		redirect(`/login?redirect=${encodeURIComponent(await askedAdminPage())}`);
	}
	if (!(await hasAdminRole())) {
		return <NoAdminAccess />;
	}
	const status = await pendingTwoStep();
	if (!status) {
		return null;
	}
	return (
		<PageShell className="space-y-6" width="narrow">
			<PageHeader
				subtitle={twoStepSubtitle(status.state)}
				title={TWO_STEP_TITLE}
			/>
			<TwoStepHere initial={status} />
		</PageShell>
	);
}
