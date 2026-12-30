import type { ReactNode } from "react";
import { InsightsShell } from "@/src/components/insights/insights-shell";
import { getServerSession } from "@/src/lib/auth-server";

export default async function InsightsLayout({
	children,
}: {
	children: ReactNode;
}) {
	// The pages send a visitor to the sign-in; the list never asks for one.
	const session = await getServerSession();
	return session ? <InsightsShell>{children}</InsightsShell> : children;
}
