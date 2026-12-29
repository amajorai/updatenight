"use client";

import { Switch } from "@updatenight/ui/components/switch";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
} from "@/src/components/community/home-rail-parts";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { JobError, saveOpenToWork } from "./jobs-api";

/** Your own page with the profile editor open (src/lib/person-page.ts). */
const PROFILE_EDITOR = "/portfolio?sheet=edit";
const HTTP_CONFLICT = 409;

const WHAT_IT_DOES =
	"See the jobs that fit your skills, your stack and your projects. Your public profile then says you are open to work.";

/** Turns job matching on and off, or says what is needed first. */
export function OpenToWorkCard({
	hasProfile,
	openToWork,
	returnTo,
	signedIn,
}: {
	hasProfile: boolean;
	openToWork: boolean;
	/** The page to come back to after signing in. */
	returnTo: string;
	signedIn: boolean;
}) {
	const router = useRouter();
	const id = useId();
	const [on, setOn] = useState(openToWork);
	const [saving, setSaving] = useState(false);
	const canSwitch = signedIn && hasProfile;

	async function change(next: boolean) {
		setOn(next);
		setSaving(true);
		try {
			await saveOpenToWork(next);
			// The matches are drawn by the server with the page.
			router.refresh();
		} catch (error) {
			setOn(!next);
			toast.error((error as Error).message);
			if (error instanceof JobError && error.status === HTTP_CONFLICT) {
				// No profile to match from yet: that is the step to take first.
				router.push(PROFILE_EDITOR);
			}
		} finally {
			setSaving(false);
		}
	}

	return (
		<section className={CARD}>
			<div className={`${CARD_TEXT} pt-2.5 ${canSwitch ? "pb-2.5" : ""}`}>
				<div className="flex items-center justify-between gap-3">
					<h2 className={SECTION_TITLE} id={id}>
						Open to work
					</h2>
					{canSwitch && (
						<Switch
							aria-labelledby={id}
							checked={on}
							disabled={saving}
							onCheckedChange={change}
						/>
					)}
				</div>
				<p className="mt-1 text-[13px] text-foreground/60 leading-5">
					{WHAT_IT_DOES}
				</p>
			</div>
			{!signedIn && (
				<Link
					className={CARD_ACTION}
					href={`/login?redirect=${encodeURIComponent(returnTo)}`}
				>
					Sign in to match
				</Link>
			)}
			{signedIn && !hasProfile && (
				<Link className={CARD_ACTION} href={PROFILE_EDITOR}>
					Create your profile first
				</Link>
			)}
		</section>
	);
}
