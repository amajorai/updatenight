import type { Metadata } from "next";

import { AccountClient } from "@/src/components/account-client";
import { getServerSession } from "@/src/lib/auth-server";

export const metadata: Metadata = {
	title: "Account — Update Night",
};

export default async function AccountPage() {
	const session = await getServerSession();
	if (!session) {
		return null;
	}

	const user = {
		email: session.user.email,
		name: session.user.name,
		username: session.user.username ?? "",
		image: session.user.image ?? null,
		tier: "free",
	};

	return <AccountClient usage={null} user={user} />;
}
