"use client";

import {
	AdminPanel,
	AdminSection,
} from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Textarea } from "@updatenight/ui/components/textarea";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import { postToSocialsAction } from "./actions";
import {
	PLATFORM_INFO,
	POST_UNKNOWN,
	type SocialAccount,
	type SocialPost,
	shortestLimit,
	stillToPost,
} from "./socials-types";

// The API may ask for a second step before it does these.
const guarded = guardActions({ postToSocialsAction });

// The words being written stay through Back, Forward and a reload of the tab.
const DRAFT_KEY = "un:admin-socials-draft";

function readDraft(): string {
	try {
		return window.sessionStorage.getItem(DRAFT_KEY) ?? "";
	} catch {
		return "";
	}
}

function keepDraft(text: string): void {
	try {
		if (text) {
			window.sessionStorage.setItem(DRAFT_KEY, text);
		} else {
			window.sessionStorage.removeItem(DRAFT_KEY);
		}
	} catch {
		// Private windows may refuse storage; the draft then lives in the page.
	}
}

export function SocialPostForm({
	accounts,
	onPosted,
}: {
	accounts: readonly SocialAccount[];
	onPosted: (post: SocialPost) => void;
}) {
	const ready = accounts.filter((account) => account.enabled);
	const [text, setText] = useState("");
	const [linkUrl, setLinkUrl] = useState("");
	const [imageUrl, setImageUrl] = useState("");
	const [chosen, setChosen] = useState<Set<string>>(
		() => new Set(ready.map((account) => account.id))
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const { confirm, dialog } = useConfirm();

	useEffect(() => {
		setText(readDraft());
	}, []);

	const write = (value: string) => {
		setText(value);
		keepDraft(value);
	};

	const pick = (id: string, on: boolean) =>
		setChosen((current) => {
			const next = new Set(current);
			if (on) {
				next.add(id);
			} else {
				next.delete(id);
			}
			return next;
		});

	const targets = ready.filter((account) => chosen.has(account.id));
	const limit = shortestLimit(ready, chosen);
	const needsImage = targets.some((a) => PLATFORM_INFO[a.platform].needsImage);
	const length = text.trim().length;

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (targets.length === 0) {
			setError("Choose at least one account.");
			return;
		}
		const confirmed = await confirm({
			title:
				targets.length === 1
					? `Post to ${targets[0]?.label}?`
					: `Post to ${targets.length} accounts?`,
			description: "It goes out publicly now and cannot be undone from here.",
			actionLabel: "Post now",
		});
		if (!confirmed) {
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const answer = await guarded.postToSocialsAction({
				text,
				accountIds: targets.map((account) => account.id),
				linkUrl,
				imageUrl,
			});
			if (!answer.ok) {
				setError(answer.error);
				return;
			}
			const sent = answer.post.results.filter((r) => r.status === "sent");
			if (sent.length === answer.post.results.length) {
				toast.success("Posted.");
				write("");
				setLinkUrl("");
				setImageUrl("");
			} else {
				// The accounts that have the post are unticked, so Post tries only
				// the others again.
				setChosen((current) => stillToPost(current, answer.post.results));
				toast.error(
					`Posted to ${sent.length} of ${answer.post.results.length}. Only the failed ones are still ticked.`
				);
			}
			onPosted(answer.post);
		} catch {
			setError(POST_UNKNOWN);
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminSection
			description="Long posts are cut to each account's limit, with the account's closing line and the link kept."
			title="Post"
		>
			<AdminPanel>
				<form className="flex flex-col gap-4" onSubmit={submit}>
					<div className="flex flex-col gap-2">
						<Label htmlFor="social-text">Post</Label>
						<Textarea
							aria-describedby="social-count"
							id="social-text"
							maxLength={5000}
							onChange={(event) => write(event.target.value)}
							required
							rows={5}
							value={text}
						/>
						<p
							className={`text-xs tabular-nums ${
								limit !== null && length > limit
									? "text-amber-800 dark:text-amber-200"
									: "text-foreground/60"
							}`}
							id="social-count"
						>
							{limit === null
								? `${length} characters`
								: `${length} of ${limit} characters before cutting`}
						</p>
					</div>
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-2 font-medium text-sm">Accounts</legend>
						{ready.length === 0 && (
							<p className="text-foreground/60 text-sm">
								Every account is paused. Turn one on above.
							</p>
						)}
						{ready.map((account) => (
							<label
								className="flex items-center gap-3 text-sm"
								htmlFor={`social-to-${account.id}`}
								key={account.id}
							>
								<Checkbox
									checked={chosen.has(account.id)}
									id={`social-to-${account.id}`}
									onCheckedChange={(on) => pick(account.id, on === true)}
								/>
								<span className="min-w-0 truncate">
									{account.label}
									<span className="ml-2 text-foreground/60">
										{PLATFORM_INFO[account.platform].label}
									</span>
								</span>
							</label>
						))}
					</fieldset>
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="flex min-w-0 flex-col gap-2">
							<Label htmlFor="social-link">Link (optional)</Label>
							<Input
								id="social-link"
								inputMode="url"
								maxLength={500}
								onChange={(event) => setLinkUrl(event.target.value)}
								placeholder="https://updatenight.com/…"
								type="url"
								value={linkUrl}
							/>
						</div>
						<div className="flex min-w-0 flex-col gap-2">
							<Label htmlFor="social-image">
								{needsImage ? "Image link" : "Image link (optional)"}
							</Label>
							<Input
								id="social-image"
								inputMode="url"
								maxLength={500}
								onChange={(event) => setImageUrl(event.target.value)}
								required={needsImage}
								type="url"
								value={imageUrl}
							/>
							{needsImage && (
								<p className="text-foreground/60 text-xs">
									Instagram only posts with a public image.
								</p>
							)}
						</div>
					</div>
					{error && (
						<p className="text-destructive text-sm" role="alert">
							{error}
						</p>
					)}
					<div>
						<Button
							disabled={busy || targets.length === 0 || length === 0}
							size="sm"
							type="submit"
						>
							{busy ? "Posting" : "Post"}
						</Button>
					</div>
				</form>
			</AdminPanel>
			{dialog}
		</AdminSection>
	);
}

export function SocialPosts({ posts }: { posts: readonly SocialPost[] }) {
	if (posts.length === 0) {
		return null;
	}
	return (
		<AdminSection title="Last posts">
			<div className="flex flex-col gap-3">
				{posts.map((post) => (
					<AdminPanel className="flex flex-col gap-3" key={post.id}>
						<div className="flex items-baseline justify-between gap-4">
							<p className="line-clamp-3 min-w-0 whitespace-pre-line text-[15px] text-foreground">
								{post.text}
							</p>
							<span className="shrink-0 text-foreground/60 text-xs tabular-nums">
								<LocalTime format="shortDateTime" value={post.createdAt} />
							</span>
						</div>
						<ul className="flex flex-col gap-1.5">
							{post.results.map((result) => (
								<li
									className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
									key={result.accountId}
								>
									{result.status === "sent" ? (
										<Badge className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
											Sent
										</Badge>
									) : (
										<Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-200">
											Failed
										</Badge>
									)}
									{result.externalUrl ? (
										<a
											className="underline underline-offset-4"
											href={result.externalUrl}
											rel="noopener noreferrer"
											target="_blank"
										>
											{result.label}
										</a>
									) : (
										<span>{result.label}</span>
									)}
									{result.error && (
										<span className="text-foreground/60">{result.error}</span>
									)}
								</li>
							))}
						</ul>
					</AdminPanel>
				))}
			</div>
		</AdminSection>
	);
}
