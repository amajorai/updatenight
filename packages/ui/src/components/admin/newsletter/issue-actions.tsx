"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminNotice,
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useId, useState } from "react";
import type { AdminIssueDetail, NewsletterApi } from "./newsletter-api";
import {
	changedWords,
	KIND_LABEL,
	plural,
	REBUILD_NOTES,
	sendRefusal,
	TEST_MAIL_PUBLIC_OFF,
	type IssueWords as Words,
} from "./newsletter-format";
import { useNewsletterWrite } from "./newsletter-parts";

/** The same limits the API checks, so the form stops at them first. */
const LIMITS = { subject: 150, preheader: 200, intro: 1500 } as const;

function Counter({ max, value }: { max: number; value: string }) {
	return (
		<span className="text-[13px] text-foreground/45 tabular-nums">
			{value.length} of {max}
		</span>
	);
}

/** Subject, preheader and intro of a draft. */
function WordsForm({
	api,
	issue,
}: {
	api: NewsletterApi;
	issue: AdminIssueDetail;
}) {
	const ids = { subject: useId(), preheader: useId(), intro: useId() };
	const saved: Words = {
		subject: issue.content.subject,
		preheader: issue.content.preheader,
		intro: issue.content.intro,
	};
	const [words, setWords] = useState<Words>(saved);
	const { busy, run } = useNewsletterWrite();
	const patch = changedWords(saved, words);
	const changed = Object.keys(patch).length > 0;
	const set = (field: keyof Words) => (value: string) =>
		setWords((current) => ({ ...current, [field]: value }));

	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={async (event) => {
				event.preventDefault();
				await run("save", () => api.editIssue(issue.id, patch), {
					failure: "The words could not be saved",
					success: "Saved",
				});
			}}
		>
			<div className="flex flex-col gap-2">
				<div className="flex items-baseline justify-between gap-3">
					<Label htmlFor={ids.subject}>Subject</Label>
					<Counter max={LIMITS.subject} value={words.subject} />
				</div>
				<Input
					className="bg-background"
					id={ids.subject}
					maxLength={LIMITS.subject}
					onChange={(event) => set("subject")(event.target.value)}
					required
					value={words.subject}
				/>
			</div>
			<div className="flex flex-col gap-2">
				<div className="flex items-baseline justify-between gap-3">
					<Label htmlFor={ids.preheader}>Preheader</Label>
					<Counter max={LIMITS.preheader} value={words.preheader} />
				</div>
				<Input
					className="bg-background"
					id={ids.preheader}
					maxLength={LIMITS.preheader}
					onChange={(event) => set("preheader")(event.target.value)}
					value={words.preheader}
				/>
			</div>
			<div className="flex flex-col gap-2">
				<div className="flex items-baseline justify-between gap-3">
					<Label htmlFor={ids.intro}>Intro</Label>
					<Counter max={LIMITS.intro} value={words.intro} />
				</div>
				<Textarea
					className="min-h-36 bg-background"
					id={ids.intro}
					maxLength={LIMITS.intro}
					onChange={(event) => set("intro")(event.target.value)}
					value={words.intro}
				/>
			</div>
			<div className="flex flex-wrap gap-2">
				<Button disabled={!changed || busy !== null} size="sm" type="submit">
					{busy === "save" ? "Saving…" : "Save"}
				</Button>
				{changed && (
					<Button
						disabled={busy !== null}
						onClick={() => setWords(saved)}
						size="sm"
						type="button"
						variant="ghost"
					>
						Undo changes
					</Button>
				)}
			</div>
		</form>
	);
}

/**
 * What an admin can do with an issue: edit, test, rebuild and send a
 * draft, or stop one that is going out. `readers` is how many readers have
 * the issue's digest on, for the send dialog. `rebuildable` is false for a
 * draft of a send that is not the next one. `publicEnabled` is false while
 * the public pages are off, and null before the overview is read.
 */
export function IssueActions({
	api,
	issue,
	publicEnabled,
	readers,
	rebuildable,
}: {
	api: NewsletterApi;
	issue: AdminIssueDetail;
	publicEnabled: boolean | null;
	readers: number | null;
	rebuildable: boolean;
}) {
	const { confirm, dialog } = useConfirm();
	const { notify } = useAdminKit();
	const { busy, run } = useNewsletterWrite();
	const kind = KIND_LABEL[issue.kind].toLowerCase();

	async function sendNow() {
		const audience =
			readers === null
				? `every reader with the ${kind} digest on`
				: `${plural(readers, "reader")} with the ${kind} digest on`;
		const ok = await confirm({
			title: `Send this issue to ${readers === null ? "every reader" : plural(readers, "reader")}?`,
			description: `"${issue.content.subject}" goes out now to ${audience}. Stop halts it part way, but emails already sent stay sent.`,
			actionLabel: "Send now",
		});
		if (ok) {
			// The server says why a send did not start; the toast names it.
			await run(
				"send",
				async () => {
					const result = await api.sendNow(issue.id);
					return result.ok
						? result
						: { ok: false, error: sendRefusal(result.error) };
				},
				{ failure: sendRefusal(undefined), success: "Sending started" }
			);
		}
	}

	async function rebuild() {
		const ok = await confirm({
			title: "Rebuild this draft?",
			description:
				"The picks and words are made again from the latest tools and news. Edits made here are lost. With too few new tools and stories the issue is stored as skipped instead.",
			actionLabel: "Rebuild",
			destructive: true,
		});
		if (!ok) {
			return;
		}
		// A rebuild can also skip the issue or leave it alone; the toast says
		// which, so "rebuilt" is never shown for a draft that is gone.
		await run(
			"rebuild",
			async () => {
				const result = await api.makeDraft(issue.kind, true);
				if (result.ok && result.status) {
					const note = REBUILD_NOTES[result.status];
					if (result.status === "made") {
						notify.success(note);
					} else {
						notify.error(note);
					}
				}
				return result;
			},
			{ failure: "The draft could not be rebuilt" }
		);
	}

	async function stop() {
		const ok = await confirm({
			title: "Stop this issue?",
			description:
				"Readers that have not got it yet will not get it. Emails already sent stay sent.",
			actionLabel: "Stop sending",
			destructive: true,
		});
		if (ok) {
			await run("stop", () => api.halt(issue.id), {
				failure: "The issue could not be stopped",
				success: "Stopped",
			});
		}
	}

	if (issue.status === "sending") {
		return (
			<AdminSection title="Going out">
				<AdminNotice
					action={
						<Button
							disabled={busy !== null}
							onClick={stop}
							size="xs"
							variant="destructive"
						>
							{busy === "stop" ? "Stopping…" : "Stop"}
						</Button>
					}
					tone="info"
				>
					This issue is being sent. The numbers update as reports come in.
				</AdminNotice>
				{dialog}
			</AdminSection>
		);
	}
	if (issue.status !== "draft") {
		return null;
	}
	return (
		<AdminSection
			description="Only a draft can change. A test goes to your own address, with plain links that count nothing."
			title="Edit and send"
		>
			<AdminPanel>
				<WordsForm
					api={api}
					issue={issue}
					key={`${issue.content.subject}|${issue.content.preheader}|${issue.content.intro}`}
				/>
			</AdminPanel>
			<div className="flex flex-wrap gap-2">
				<Button
					disabled={busy !== null}
					onClick={() =>
						run("test", () => api.sendTest(issue.id), {
							failure: "The test email was not sent",
							success: "Test email sent to your address",
						})
					}
					size="sm"
					variant="secondary"
				>
					{busy === "test" ? "Sending the test…" : "Send me a test"}
				</Button>
				{rebuildable && (
					<Button
						disabled={busy !== null}
						onClick={rebuild}
						size="sm"
						variant="secondary"
					>
						{busy === "rebuild" ? "Rebuilding…" : "Rebuild"}
					</Button>
				)}
				<Button disabled={busy !== null} onClick={sendNow} size="sm">
					{busy === "send" ? "Starting…" : "Send now"}
				</Button>
			</div>
			{publicEnabled === false && (
				<p className="text-[14px] text-foreground/55">{TEST_MAIL_PUBLIC_OFF}</p>
			)}
			{!rebuildable && (
				<p className="text-[14px] text-foreground/55">
					Rebuild works on the draft of the next {kind} send only.
				</p>
			)}
			{dialog}
		</AdminSection>
	);
}
