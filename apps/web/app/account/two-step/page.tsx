import type { TwoStepStatus } from "@updatenight/config/two-step";
import type { Metadata } from "next";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { TwoStepSetup } from "@/src/components/two-step/two-step-setup";
import {
	TWO_STEP_TITLE,
	twoStepSubtitle,
} from "@/src/components/two-step/two-step-words";
import { authReturnPath } from "@/src/lib/auth-return-path";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

export const metadata: Metadata = { title: TWO_STEP_TITLE };

/** Where the page leads on to when the link asked for nothing. */
const ACCOUNT_PAGE = "/account";

/** Sets up a second step, or confirms with one, then leads on to `?next=`. */
export default async function TwoStepPage({
	searchParams,
}: {
	searchParams: Promise<{ next?: string | string[] }>;
}) {
	// The account layout sends a signed-out visitor to the sign-in page.
	if (!(await getServerSession())) {
		return null;
	}
	const [{ next }, status] = await Promise.all([
		searchParams,
		// Without an answer the page asks again from the browser.
		serverFetch<TwoStepStatus>("/api/two-step").catch(() => null),
	]);
	return (
		<PageShell className="space-y-6" width="narrow">
			<PageHeader
				subtitle={twoStepSubtitle(status?.state)}
				title={TWO_STEP_TITLE}
			/>
			<TwoStepSetup
				initial={status}
				next={next ? authReturnPath(next) : ACCOUNT_PAGE}
			/>
		</PageShell>
	);
}
