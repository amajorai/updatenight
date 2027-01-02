"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import {
	RadioGroup,
	RadioGroupItem,
} from "@updatenight/ui/components/radio-group";
import { cn } from "@updatenight/ui/lib/utils";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { apiPost } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { reportFailure } from "./report-failure";

/** What can be reported, as the API takes it. */
export interface ReportTarget {
	/** The word for it in the menu and the dialog: "post", "story", "tool". */
	noun: string;
	/**
	 * Where a direct message is reported: at its own address, which checks that
	 * the viewer can see it. Everything else goes to /api/reports.
	 */
	path?: string;
	/** The post that holds a reply; only for a reply. */
	postId?: string;
	targetId: string;
	targetType: "entry" | "message" | "news" | "post" | "reply" | "todo";
}

/** The reasons, in the order X and Threads ask them. */
export const REPORT_REASONS = [
	{
		hint: "Ads, scams, fake links or the same thing over and over",
		label: "Spam",
		value: "spam",
	},
	{
		hint: "Insults, bullying or unwanted attention aimed at someone",
		label: "Harassment or bullying",
		value: "harassment",
	},
	{
		hint: "Attacks people for their race, religion, gender or who they are",
		label: "Hate",
		value: "hate",
	},
	{
		hint: "Threats, or praise for violence",
		label: "Violence or threats",
		value: "violence",
	},
	{
		hint: "Nudity or sexual content",
		label: "Sexual content",
		value: "sexual",
	},
	{
		hint: "False claims, a wrong link or a fake product",
		label: "False or misleading",
		value: "misleading",
	},
	{
		hint: "Suicide, self-harm or eating disorders",
		label: "Self-harm",
		value: "self-harm",
	},
	{
		hint: "Tell us what is wrong below",
		label: "Something else",
		value: "other",
	},
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

/** The longest note the API keeps. */
const NOTE_MAX = 500;

const HTTP_UNAUTHORIZED = 401;

/**
 * Asks why a post (or a story, a tool, a reply) is reported, then sends it
 * to the admins. A visitor is sent to sign in first. Once sent, `onReported`
 * lets the card leave the feed, as X does.
 */
export function ReportDialog({
	onOpenChange,
	onReported,
	open,
	target,
}: {
	onOpenChange: (open: boolean) => void;
	onReported: () => void;
	open: boolean;
	target: ReportTarget;
}) {
	const router = useRouter();
	const pathname = usePathname();
	const [reason, setReason] = useState<ReportReason | null>(null);
	const [note, setNote] = useState("");
	const [sending, setSending] = useState(false);
	const name = useId();
	const isMessage = target.targetType === "message";

	async function send() {
		if (!reason) {
			return;
		}
		setSending(true);
		try {
			const why = { note: note.trim() || undefined, reason };
			await (target.path
				? apiPost(target.path, why)
				: apiPost("/api/reports", {
						...why,
						postId: target.postId,
						targetId: target.targetId,
						targetType: target.targetType,
					}));
			onOpenChange(false);
			onReported();
			toast.success(
				isMessage
					? "Thanks for telling us. We'll review this message."
					: `Thanks for telling us. We'll review this ${target.noun}, and you won't see it again.`
			);
		} catch (error) {
			if (error instanceof ApiError && error.status === HTTP_UNAUTHORIZED) {
				router.push(`/login?redirect=${encodeURIComponent(pathname || "/")}`);
				return;
			}
			toast.error(reportFailure(error, target.noun));
		} finally {
			setSending(false);
		}
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-4 sm:max-w-md" data-report-dialog="">
				<CredenzaHeader>
					<CredenzaTitle>Report this {target.noun}</CredenzaTitle>
					<CredenzaDescription>
						{isMessage
							? "Why are you reporting it? Admins get a copy of this message and up to three before it. The person who sent it is not told."
							: "Why are you reporting it? Admins check every report. The person who posted it is not told who reported."}
					</CredenzaDescription>
				</CredenzaHeader>
				{/* A phone's sheet scrolls as a whole; a box that scrolls inside it
				    would be squeezed to half a line. */}
				<RadioGroup
					aria-label="Reason"
					className="-mx-2 w-auto gap-0.5 sm:max-h-[46vh] sm:overflow-y-auto"
					name={name}
					onValueChange={setReason}
					value={reason}
				>
					{REPORT_REASONS.map((option) => (
						<label
							className={cn(
								"relative flex cursor-pointer items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-frame",
								reason === option.value && "bg-frame"
							)}
							htmlFor={`${name}-${option.value}`}
							key={option.value}
						>
							<RadioGroupItem
								className="mt-1"
								id={`${name}-${option.value}`}
								value={option.value}
							/>
							<span className="min-w-0">
								<span className="block font-medium text-[14px] text-foreground">
									{option.label}
								</span>
								<span className="block text-[13px] text-foreground/60 leading-snug">
									{option.hint}
								</span>
							</span>
						</label>
					))}
				</RadioGroup>
				<label className="block">
					<span className="font-medium text-[13px] text-foreground/70">
						Anything else? (optional)
					</span>
					<textarea
						className="mt-1.5 block min-h-20 w-full resize-y rounded-2xl bg-frame px-3.5 py-2.5 text-[14px] outline-none placeholder:text-foreground/60 focus-visible:ring-2 focus-visible:ring-ring"
						maxLength={NOTE_MAX}
						onChange={(event) => setNote(event.target.value)}
						placeholder="A link, a name, or what makes it wrong"
						value={note}
					/>
				</label>
				<CredenzaFooter>
					<Button
						onClick={() => onOpenChange(false)}
						type="button"
						variant="ghost"
					>
						Cancel
					</Button>
					<Button
						disabled={!reason || sending}
						onClick={send}
						type="button"
						variant="destructive"
					>
						{sending ? "Sending…" : "Report"}
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
