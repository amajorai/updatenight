import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { TwoStepHere } from "@/src/components/two-step/two-step-here";
import {
	TWO_STEP_TITLE,
	twoStepSubtitle,
} from "@/src/components/two-step/two-step-words";
import { hasAdminRole, pendingTwoStep } from "./viewer";

/**
 * What an admin page shows in its place while the second step is missing or
 * has to be confirmed. The address stays the same, so the page the admin
 * wanted opens as soon as that is done. Nothing for a visitor: the layout
 * redirects or shows its notice.
 */
export async function AdminGate() {
	const status = (await hasAdminRole()) ? await pendingTwoStep() : null;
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
