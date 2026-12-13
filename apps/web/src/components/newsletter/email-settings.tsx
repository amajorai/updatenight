"use client";

import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { authClient } from "@/src/lib/auth-client";
import { myNewsletter, useLiveState } from "@/src/lib/live-state";
import {
	getMyNewsletter,
	type MyNewsletter,
	saveMyNewsletter,
} from "@/src/lib/newsletter";
import { CadenceEditor } from "./cadence-editor";

const LINK =
	"font-medium text-foreground underline underline-offset-2 hover:no-underline";

/**
 * The "Email" section of the account page: the weekly and daily digest for
 * the address of the account. The first answer comes from the server
 * render; null means it could not be read, and the section offers a retry.
 */
export function EmailSettings({ initial }: { initial: MyNewsletter | null }) {
	const [loaded, setLoaded] = useState(initial);
	// A save made in this tab wins over the page Back replays from before it.
	const data = useLiveState(myNewsletter, "me") ?? loaded;
	const setData = (next: MyNewsletter) => myNewsletter.set("me", next);
	const [retrying, setRetrying] = useState(false);
	const [retryFailed, setRetryFailed] = useState(false);
	// The server decides by the stored account whether a save may change the
	// list. The session's copy only picks the words for a save that did not.
	const { data: session } = authClient.useSession();
	const addressVerified = session?.user.emailVerified ?? null;

	async function retry() {
		setRetrying(true);
		const result = await getMyNewsletter();
		setRetrying(false);
		if (result.ok) {
			setLoaded(result.data);
			setRetryFailed(false);
			return;
		}
		setRetryFailed(true);
	}

	return (
		<section aria-labelledby="account-email" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-email">
				Email
			</h2>
			<p className="mb-5 text-muted-foreground text-xs">
				The Update Night digest, sent to the address of your account.{" "}
				<Link className={LINK} href="/newsletter">
					Read past issues
				</Link>
			</p>
			{data ? (
				<CadenceEditor
					addressVerified={addressVerified}
					buttonClassName="w-auto"
					dailyAvailable={data.dailyAvailable}
					onSave={saveMyNewsletter}
					onSaved={(saved) =>
						setData({
							dailyAvailable:
								saved.preferences?.dailyAvailable ?? data.dailyAvailable,
							preferences: saved.preferences ?? data.preferences,
						})
					}
					preferences={data.preferences}
				/>
			) : (
				<div className="space-y-3">
					<p className="text-foreground/70 text-sm">
						Your email settings could not be loaded right now.
					</p>
					<Button
						disabled={retrying}
						onClick={retry}
						size="sm"
						type="button"
						variant="outline"
					>
						{retrying ? "Loading" : "Try again"}
					</Button>
					{retryFailed && (
						<p className="text-destructive text-sm" role="alert">
							That did not work. Please try again in a few minutes.
						</p>
					)}
				</div>
			)}
		</section>
	);
}
