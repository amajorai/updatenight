import type { OwnToolRequest } from "@updatenight/types/tool-request";
import { EmptyState } from "@updatenight/ui/components/empty";
import type { Metadata } from "next";

import { PageShell } from "@/src/components/page-shell";
import { OwnRequests } from "@/src/components/requests/own-requests";
import { placeName } from "@/src/lib/names";
import { serverFetch } from "@/src/lib/server-api";

const NAME = placeName("/account/requests");

// Private page: the account layout sends a signed-out visitor to sign in and
// marks everything under /account as noindex.
export const metadata: Metadata = { title: NAME };

export default async function AccountRequestsPage() {
	let requests: OwnToolRequest[] | null = null;
	try {
		requests = await serverFetch<OwnToolRequest[]>("/api/tool-requests/mine");
	} catch {
		requests = null;
	}
	if (!requests) {
		return (
			<PageShell width="narrow">
				<EmptyState
					description="Your requests could not be loaded. Reload the page in a moment."
					headingLevel="h1"
					title={NAME}
				/>
			</PageShell>
		);
	}
	return <OwnRequests requests={requests} />;
}
