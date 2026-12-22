"use client";

import {
	AdminNotice,
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import { fetchOutreachAction, type OutreachLoad } from "./actions";
import {
	OutreachLog,
	OutreachRejectedList,
	OutreachSends,
} from "./outreach-lists";
import { OutreachOptOuts } from "./outreach-optouts";
import { OutreachQueue } from "./outreach-queue";
import { OutreachReplies } from "./outreach-replies";
import { OutreachCaps, OutreachSending } from "./outreach-sending";

// The API may ask for a second step before it does these.
const guarded = guardActions({ fetchOutreachAction });

const TITLE = "Outreach";

export function OutreachPage({ initial }: { initial: OutreachLoad }) {
	const [load, setLoad] = useState(initial);
	const [checking, setChecking] = useState(false);

	const reload = async () => {
		const fresh = await guarded.fetchOutreachAction();
		if (fresh.state === "ready") {
			setLoad(fresh);
		} else {
			toast.error("Outreach could not be loaded.");
		}
	};

	const checkAgain = async () => {
		setChecking(true);
		try {
			await reload();
		} finally {
			setChecking(false);
		}
	};

	if (load.state !== "ready") {
		return (
			<AdminPage width="narrow">
				<AdminPageHeader title={TITLE} />
				<AdminNotice
					action={
						<button onClick={checkAgain} type="button">
							Try again
						</button>
					}
				>
					Outreach could not be loaded.
				</AdminNotice>
			</AdminPage>
		);
	}

	const { view } = load;
	const sendingAllowed = view.stoppedBy.length === 0;

	return (
		<AdminPage width="narrow">
			<AdminPageHeader
				actions={
					<Button
						disabled={checking}
						onClick={checkAgain}
						size="sm"
						variant="secondary"
					>
						{checking ? "Checking" : "Check again"}
					</Button>
				}
				subtitle={`Cold email to builders, from ${view.sender} through our own useSend server. The scheduler sends; nothing here sends a first email by hand.`}
				title={TITLE}
			/>
			{sendingAllowed ? (
				<AdminNotice tone="success">
					Sending is on. Up to {view.caps.dailyCap} emails go out today.
				</AdminNotice>
			) : (
				<AdminNotice tone="warning">
					Nothing is being sent. {view.stoppedBy.join(" ")}
				</AdminNotice>
			)}
			<OutreachSending onChanged={reload} view={view} />
			<OutreachCaps view={view} />
			<OutreachQueue onChanged={reload} view={view} />
			<OutreachReplies
				onChanged={reload}
				replies={view.lists.replies}
				sendingAllowed={sendingAllowed}
			/>
			<OutreachSends sends={view.lists.sends} />
			<OutreachOptOuts
				onChanged={reload}
				suppressions={view.lists.suppressions}
				total={view.lists.suppressionTotal}
			/>
			<OutreachRejectedList rejected={view.lists.rejected} />
			<OutreachLog events={view.lists.events} />
		</AdminPage>
	);
}
