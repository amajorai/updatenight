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
import { fetchAdminSocialsAction } from "./actions";
import { SocialAccounts } from "./socials-accounts";
import { SocialPostForm, SocialPosts } from "./socials-post";
import type { SocialPost, SocialsLoad } from "./socials-types";
import { TregConnect } from "./treg-connect";

// The API may ask for a second step before it does these.
const guarded = guardActions({ fetchAdminSocialsAction });

const TITLE = "Socials";

export function AdminSocialsPage({ initial }: { initial: SocialsLoad }) {
	const [load, setLoad] = useState(initial);
	const [checking, setChecking] = useState(false);

	const reload = async (): Promise<void> => {
		const fresh = await guarded.fetchAdminSocialsAction();
		if (fresh.state === "ready") {
			setLoad(fresh);
		} else {
			toast.error("Socials could not be loaded.");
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
					Socials could not be loaded.
				</AdminNotice>
			</AdminPage>
		);
	}

	const { status } = load;
	const posted = (post: SocialPost) =>
		setLoad({
			state: "ready",
			status: { ...status, posts: [post, ...status.posts] },
		});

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
				subtitle="Post to Update Night's social accounts through Treg. Sign in to Treg, link each account there, then set how posts look on each one."
				title={TITLE}
			/>
			<TregConnect onChanged={reload} status={status} />
			{status.connected && (
				<SocialAccounts onChanged={reload} status={status} />
			)}
			{status.connected && status.accounts.length > 0 && (
				<SocialPostForm accounts={status.accounts} onPosted={posted} />
			)}
			<SocialPosts posts={status.posts} />
		</AdminPage>
	);
}
