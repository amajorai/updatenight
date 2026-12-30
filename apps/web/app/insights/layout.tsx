import type { ReactNode } from "react";
import { InsightsShell } from "@/src/components/insights/insights-shell";
import { getSessionIfKnown } from "@/src/lib/session-if-known";

export default async function InsightsLayout({
	children,
}: {
	children: ReactNode;
}) {
	// The pages send a visitor to the sign-in; the list never asks for one.
	const session = await getSessionIfKnown();
	return session ? <InsightsShell>{children}</InsightsShell> : children;
}
