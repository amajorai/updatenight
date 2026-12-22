import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TwoStepHost } from "@/src/components/two-step/two-step-host";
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
		redirect("/login?redirect=%2Faccount");
	}
	return (
		<>
			{children}
			<TwoStepHost />
		</>
	);
}
