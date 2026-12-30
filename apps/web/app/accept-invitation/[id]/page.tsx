import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/src/lib/auth-server";
import { NO_INDEX } from "@/src/lib/site";
import { AcceptInvitation } from "./accept-invitation";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Invitation",
};

/** Where the link of an invitation mail leads: the invited member joins here. */
export default async function AcceptInvitationPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const path = `/accept-invitation/${encodeURIComponent(id)}`;
	const session = await getServerSession();
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent(path)}`);
	}
	return <AcceptInvitation email={session.user.email} id={id} path={path} />;
}
