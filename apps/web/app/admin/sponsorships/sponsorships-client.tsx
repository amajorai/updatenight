"use client";

import {
	type SponsorshipsApi,
	SponsorshipsView,
} from "@updatenight/ui/components/admin/sponsorships/sponsorships-view";
import type { ComponentProps } from "react";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	bulkApproveSponsorshipsAction,
	bulkCancelSponsorshipsAction,
	fetchAdminSponsorshipsAction,
} from "./actions";

const api = guardActions<SponsorshipsApi>({
	bulkApprove: bulkApproveSponsorshipsAction,
	bulkCancel: bulkCancelSponsorshipsAction,
	fetchAll: fetchAdminSponsorshipsAction,
});

export function SponsorshipsClient(
	props: Omit<ComponentProps<typeof SponsorshipsView>, "api">
) {
	return <SponsorshipsView api={api} {...props} />;
}
