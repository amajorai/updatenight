"use client";

import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
	NewsletterNotice,
	NOTICE_LINK,
} from "@/src/components/newsletter/newsletter-notice";
import { NoticeSkeleton } from "@/src/components/skeletons/notice-skeleton";
import { authClient } from "@/src/lib/auth-client";
import {
	INVITATION_PROBLEMS,
	type InvitationProblem,
	invitationProblem,
} from "@/src/lib/invitation-problem";

interface Invitation {
	inviterEmail: string;
	organizationName: string;
	organizationSlug: string;
}

/** Shows who invites to which publisher, and joins on the button. */
export function AcceptInvitation({ id }: { id: string }) {
	const router = useRouter();
	const [invitation, setInvitation] = useState<Invitation | null>(null);
	const [problem, setProblem] = useState<InvitationProblem | null>(null);
	const [joining, setJoining] = useState(false);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let current = true;
		async function load() {
			try {
				const { data, error } = await authClient.organization.getInvitation({
					query: { id },
				});
				if (!current) {
					return;
				}
				if (data) {
					setInvitation(data);
				} else {
					setProblem(invitationProblem(error));
				}
			} catch {
				if (current) {
					setProblem("unavailable");
				}
			}
		}
		load();
		return () => {
			current = false;
		};
	}, [id]);

	async function onJoin(slug: string) {
		setJoining(true);
		setFailed(false);
		try {
			const { error } = await authClient.organization.acceptInvitation({
				invitationId: id,
			});
			if (!error) {
				router.replace(`/org/${encodeURIComponent(slug)}`);
				return;
			}
			const why = invitationProblem(error);
			if (why !== "unavailable") {
				// Trying again cannot help, so the reason takes the button's place.
				setProblem(why);
				return;
			}
		} catch {
			// Shown below like any other failed try.
		}
		setJoining(false);
		setFailed(true);
	}

	if (problem) {
		const { text, title } = INVITATION_PROBLEMS[problem];
		return (
			<NewsletterNotice text={text} title={title}>
				<Link className={`${NOTICE_LINK} text-sm`} href="/account">
					Open your account
				</Link>
			</NewsletterNotice>
		);
	}
	if (!invitation) {
		return <NoticeSkeleton label="Loading the invitation" />;
	}
	return (
		<NewsletterNotice
			text={`${invitation.inviterEmail} invited you to the team.`}
			title={`Join ${invitation.organizationName}`}
		>
			<div className="space-y-3">
				<Button
					className="w-full"
					disabled={joining}
					onClick={() => onJoin(invitation.organizationSlug)}
					type="button"
				>
					{joining ? "Joining" : "Join the team"}
				</Button>
				{failed && (
					<p className="text-destructive text-sm" role="alert">
						That did not work. Please try again.
					</p>
				)}
			</div>
		</NewsletterNotice>
	);
}
