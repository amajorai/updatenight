"use client";

import type { CommunityAuthor } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect } from "react";
import { fitTextarea, REPLY_MAX_HEIGHT } from "./reply-float";

const SURFACES = {
	/** Over the page on a wide screen: a soft lift, no outline, reads as a box. */
	float:
		"rounded-3xl bg-popover text-popover-foreground shadow-[0_12px_32px_-12px_rgb(0_0_0/0.22)] dark:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.6)]",
	/** Pinned in the phone sheet: a filled pill, its tone alone sets it apart. */
	sheet: "rounded-3xl bg-muted text-foreground",
};

/**
 * The box that writes a reply: one line that grows with the words, and the
 * plain round send button of Threads. When it answers someone, a chip above
 * it says who, and its cross goes back to answering the post.
 */
export function ReplyForm({
	authenticated,
	className,
	error,
	fieldRef,
	id,
	loginHref,
	onCancelReplyTo,
	onChange,
	onSubmit,
	replyTo,
	saving,
	value,
	variant = "float",
}: {
	/** "sheet" in the phone sheet, "float" over the page on a wide screen. */
	variant?: keyof typeof SURFACES;
	authenticated: boolean;
	className?: string;
	/** Why the last reply did not go, shown above the box. */
	error?: string | null;
	fieldRef: React.RefObject<HTMLTextAreaElement | null>;
	id: string;
	loginHref: string;
	onCancelReplyTo?: () => void;
	onChange: (value: string) => void;
	onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
	/** The person this reply answers, if it answers a reply. */
	replyTo?: CommunityAuthor | null;
	saving: boolean;
	value: string;
}) {
	// The field is one line tall until the words need more, then scrolls.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the value is what changes the height
	useLayoutEffect(() => {
		const textarea = fieldRef.current;
		if (!textarea) {
			return;
		}
		textarea.style.height = "auto";
		// Not laid out yet (a sheet before it opens): keep the one-row height
		// rather than pinning it to nothing, which hides the placeholder.
		if (textarea.scrollHeight === 0) {
			textarea.style.height = "";
			return;
		}
		const { height, scrolls } = fitTextarea(textarea.scrollHeight);
		textarea.style.height = `${height}px`;
		textarea.style.overflowY = scrolls ? "auto" : "hidden";
	}, [value]);

	if (!authenticated) {
		return (
			<div
				className={cn(
					SURFACES[variant],
					"flex items-center justify-between gap-3 py-2 pr-2 pl-5",
					className
				)}
			>
				<p className="text-[14px] text-foreground/65">Sign in to reply</p>
				<Link
					className="inline-flex h-9 pointer-coarse:h-11 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
					href={loginHref}
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className={className}>
			{error && (
				<p className="mb-2 px-2 text-[13px] text-destructive" role="alert">
					{error}
				</p>
			)}
			{replyTo && (
				<div className="mb-2 flex items-center justify-between gap-2 pl-4 text-[13px] text-foreground/60">
					<span className="truncate">
						Replying to{" "}
						<span className="font-medium text-foreground">
							@{replyTo.handle}
						</span>
					</span>
					<button
						aria-label="Stop replying to this reply"
						className="flex pointer-coarse:size-11 size-8 shrink-0 items-center justify-center rounded-full outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						onClick={onCancelReplyTo}
						type="button"
					>
						<X className="size-4" />
					</button>
				</div>
			)}
			<form
				className={cn(
					SURFACES[variant],
					"flex min-h-11 items-end gap-2 py-1.5 pr-1.5 pl-4",
					variant === "float" &&
						"transition-shadow focus-within:shadow-[0_18px_44px_-14px_rgb(0_0_0/0.34)] dark:focus-within:shadow-[0_18px_44px_-14px_rgb(0_0_0/0.8)]"
				)}
				onSubmit={onSubmit}
			>
				<label className="sr-only" htmlFor={id}>
					{replyTo ? `Reply to @${replyTo.handle}` : "Write a reply"}
				</label>
				<textarea
					className="min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-[16px] leading-6 outline-none placeholder:text-foreground/40 sm:text-[14px]"
					id={id}
					maxLength={800}
					onChange={(event) => onChange(event.target.value)}
					onKeyDown={(event) => {
						if (event.nativeEvent.isComposing || event.keyCode === 229) {
							return;
						}
						if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
							event.preventDefault();
							event.currentTarget.form?.requestSubmit();
						}
					}}
					placeholder={
						replyTo ? `Reply to @${replyTo.handle}` : "Write a reply"
					}
					ref={fieldRef}
					rows={1}
					style={{ maxHeight: REPLY_MAX_HEIGHT }}
					value={value}
				/>
				<button
					aria-label="Post reply"
					className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background outline-none transition-opacity after:absolute after:-inset-1.5 after:content-[''] hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
					disabled={!value.trim() || saving}
					type="submit"
				>
					<ArrowUp className="size-4" strokeWidth={2.25} />
				</button>
			</form>
		</div>
	);
}
