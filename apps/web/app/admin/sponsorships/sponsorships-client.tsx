"use client";

import {
	type SponsorshipsApi,
	SponsorshipsView,
} from "@updatenight/ui/components/admin/sponsorships/sponsorships-view";
import type { ComponentProps } from "react";
import { findTools } from "@/src/lib/tool-search";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	bulkApproveSponsorshipsAction,
	bulkCancelSponsorshipsAction,
	fetchAdminSponsorshipsAction,
	linkSponsorToolAction,
} from "./actions";

const api = guardActions<SponsorshipsApi>({
	bulkApprove: bulkApproveSponsorshipsAction,
	bulkCancel: bulkCancelSponsorshipsAction,
	fetchAll: fetchAdminSponsorshipsAction,
	linkTool: linkSponsorToolAction,
});

export function SponsorshipsClient(
	props: Omit<ComponentProps<typeof SponsorshipsView>, "api" | "findTools">
) {
	return <SponsorshipsView api={api} findTools={findTools} {...props} />;
}
