import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { TwoStepHost } from "@/src/components/two-step/two-step-host";
import { ASKED_ADDRESS_HEADER } from "@/src/lib/asked-address";
import { accountReturnPath } from "@/src/lib/auth-return-path";
import { getServerSession } from "@/src/lib/auth-server";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { robots: NO_INDEX };

export default async function AccountLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await getServerSession();
	if (!session) {
		// A layout does not know its address; proxy.ts passes it on.
		const asked = (await headers()).get(ASKED_ADDRESS_HEADER);
		redirect(`/login?redirect=${encodeURIComponent(accountReturnPath(asked))}`);
	}
	return (
		<>
			{children}
			<TwoStepHost />
		</>
	);
}
