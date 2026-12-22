import type { TwoStepStatus } from "@updatenight/config/two-step";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { TwoStepSetup } from "@/src/components/two-step/two-step-setup";
import { authReturnPath } from "@/src/lib/auth-return-path";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";

const TITLE = "Two-step sign-in";

export const metadata: Metadata = { title: TITLE };

/** Where the page leads on to when the link asked for nothing. */
const ACCOUNT_PAGE = "/account";

function subtitleOf(status: TwoStepStatus | null): ReactNode {
	if (status?.state === "confirm") {
		return "Confirm it is you to open the admin pages.";
	}
	if (status?.state === "setup") {
		return "The admin pages need a second step. Set up an authenticator app, a passkey, or both.";
	}
	if (status?.state === "notice" && status.enforceAt) {
		return (
			<>
				From <LocalTime format="dateTime" value={status.enforceAt} /> the admin
				pages need a second step. Set up an authenticator app, a passkey, or
				both.
			</>
		);
	}
	return "A second step keeps your account safe when somebody learns your password.";
}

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
			<PageHeader subtitle={subtitleOf(status)} title={TITLE} />
			<TwoStepSetup
				initial={status}
				next={next ? authReturnPath(next) : ACCOUNT_PAGE}
			/>
		</PageShell>
	);
}
