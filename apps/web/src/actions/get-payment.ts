import "server-only";

import { headers } from "next/headers";
import { authClient } from "@/src/lib/auth-client";

export async function getPayment() {
	const headersList = await headers();
	const cookie = headersList.get("cookie") ?? "";
	const { data: customerState } = await authClient.customer.state({
		fetchOptions: {
			headers: { cookie },
		},
	});
	return customerState;
}
