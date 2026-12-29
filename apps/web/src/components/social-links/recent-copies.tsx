"use client";

import {
	type CrossPost,
	type CrossPostStatus,
	type MySocialLinks,
	SOCIAL_LINK_PLATFORM_LABELS,
} from "@updatenight/types/social-links";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import Link from "next/link";
import { useState } from "react";
import { type LinkCall, markCopySent, retryCopy } from "@/src/lib/social-links";

const STATUS_LABELS: Record<CrossPostStatus, string> = {
	failed: "Failed",
	queued: "Waiting",
	sending: "Sending",
	sent: "Sent",
	unknown: "Not confirmed",
};

const LINK = "underline underline-offset-2 hover:no-underline";

/**
 * The latest copies of the member's posts and how each one ended. A failed
 * one can be sent again; one whose answer never came is up to the member.
 */
export function RecentCopies({
	allowed,
	copies,
	onSaved,
}: {
	allowed: boolean;
	copies: CrossPost[];
	onSaved: (next: MySocialLinks) => void;
}) {
	const { confirm, dialog } = useConfirm();
	const [busyId, setBusyId] = useState<string | null>(null);
	const [problem, setProblem] = useState<{ id: string; text: string } | null>(
		null
	);

	async function run(
		id: string,
		work: (id: string) => Promise<LinkCall<MySocialLinks>>
	) {
		setBusyId(id);
		setProblem(null);
		const result = await work(id);
		setBusyId(null);
		if ("error" in result) {
			setProblem({ id, text: result.error });
		} else {
			onSaved(result.value);
		}
	}

	async function sendAgain(copy: CrossPost) {
		const sure = await confirm({
			actionLabel: "Send again",
			description: `If the post is on ${copy.handle} already, it can show up there twice. Look there first.`,
			title: "Send this post again?",
		});
		if (sure) {
			await run(copy.id, retryCopy);
		}
	}

	return (
		<div className="py-5 first:pt-0 last:pb-0">
			<h3 className="font-medium text-[14.5px] text-foreground">
				Recent posts to your accounts
			</h3>
			<ul className="mt-3 space-y-4">
				{copies.map((copy) => (
					<li
						className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2"
						key={copy.id}
					>
						<div className="min-w-0 flex-1 basis-56 text-[13.5px] leading-relaxed">
							<p className="break-words text-foreground">
								<span className="font-medium">
									{STATUS_LABELS[copy.status]}
								</span>{" "}
								· {copy.handle}
							</p>
							<p className="text-foreground/55">
								<LocalTime format="shortDateTime" value={copy.createdAt} /> ·{" "}
								<Link className={LINK} href={`/posts/${copy.postId}`}>
									Post here
								</Link>
								{copy.url && (
									<>
										{" "}
										·{" "}
										<a
											className={LINK}
											href={copy.url}
											rel="noopener noreferrer"
											target="_blank"
										>
											On {SOCIAL_LINK_PLATFORM_LABELS[copy.platform]}
										</a>
									</>
								)}
							</p>
							{copy.reason && (
								<p className="text-foreground/70">{copy.reason}</p>
							)}
							{problem?.id === copy.id && (
								<p className="text-destructive" role="alert">
									{problem.text}
								</p>
							)}
						</div>
						{copy.status === "failed" && allowed && (
							<Button
								disabled={busyId !== null}
								onClick={() => run(copy.id, retryCopy)}
								size="sm"
								type="button"
								variant="outline"
							>
								Retry
							</Button>
						)}
						{copy.status === "unknown" && (
							<div className="flex flex-wrap gap-2">
								<Button
									disabled={busyId !== null}
									onClick={() => run(copy.id, markCopySent)}
									size="sm"
									type="button"
									variant="outline"
								>
									It is there
								</Button>
								{allowed && (
									<Button
										disabled={busyId !== null}
										onClick={() => sendAgain(copy)}
										size="sm"
										type="button"
										variant="outline"
									>
										Send again
									</Button>
								)}
							</div>
						)}
					</li>
				))}
			</ul>
			{dialog}
		</div>
	);
}
