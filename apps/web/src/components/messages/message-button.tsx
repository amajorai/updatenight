"use client";

import { MESSAGE_MAX_LENGTH, type MessageContact } from "@updatenight/types";
import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Mail } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { signUpHref } from "@/src/components/community/thread/thread-model";
import { FieldEmojiButton } from "@/src/components/emoji/field-emoji-button";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiGet } from "@/src/lib/api";
import {
	contactApiPath,
	conversationPath,
	messageError,
} from "@/src/lib/messages";
import { rememberAction } from "@/src/lib/pending-action";
import { pendingActionCopy } from "@/src/lib/pending-action-copy";
import {
	type OpenAction,
	takeOpen,
	useOpenOffer,
} from "@/src/lib/pending-open";
import { useViewer } from "@/src/lib/use-viewer";
import { REFUSED, sendFirstMessage } from "./first-message";

/** One notice for the first message: the next try takes it away. */
const NOTICE = "first-message";

/** The first message to somebody, in a dialog on their profile. */
function FirstMessageDialog({
	handle,
	name,
	onOpenChange,
	open,
}: {
	handle: string;
	name: string;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	const router = useRouter();
	const [body, setBody] = useState("");
	const fieldId = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const [sending, setSending] = useState(false);
	// One id for this message, so trying again never sends it twice. A changed
	// text is another message and gets another id.
	const [clientId, setClientId] = useState<string | null>(null);

	function write(text: string) {
		setBody(text);
		setClientId(null);
	}

	async function send(event: FormEvent) {
		event.preventDefault();
		if (sending || !body.trim()) {
			return;
		}
		const id = clientId ?? crypto.randomUUID();
		setClientId(id);
		setSending(true);
		const result = await sendFirstMessage(handle, { body, clientId: id });
		if ("problem" in result) {
			toast.error(result.problem, { id: NOTICE });
			setSending(false);
			return;
		}
		toast.dismiss(NOTICE);
		// It stays open until the conversation is there. Closed first, a phone's
		// sheet takes its Back step off the history, and that Back can undo the
		// page change.
		router.push(conversationPath(result.conversationId));
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-4 sm:max-w-md">
				<CredenzaHeader>
					<CredenzaTitle>Message {name}</CredenzaTitle>
					<CredenzaDescription>
						If {name} doesn't follow you, this arrives as a request. You can
						write again once it is accepted.
					</CredenzaDescription>
				</CredenzaHeader>
				<form className="contents" onSubmit={send}>
					<div>
						<label className="sr-only" htmlFor={fieldId}>
							Your message
						</label>
						<textarea
							className="block max-h-[30dvh] min-h-28 w-full resize-y rounded-2xl bg-frame px-3.5 py-2.5 text-[15px] outline-none placeholder:text-foreground/60 focus-visible:ring-2 focus-visible:ring-ring"
							id={fieldId}
							maxLength={MESSAGE_MAX_LENGTH}
							onChange={(event) => write(event.target.value)}
							placeholder="Write a message"
							readOnly={sending}
							ref={field}
							value={body}
						/>
						<div className="mt-1 flex items-center justify-between">
							{!sending && (
								<FieldEmojiButton
									className="-ml-1 flex pointer-coarse:size-11 size-9 cursor-pointer items-center justify-center rounded-full text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
									field={field}
									max={MESSAGE_MAX_LENGTH}
									onText={write}
								/>
							)}
							<span className="ml-auto text-[12.5px] text-foreground/60 tabular-nums">
								{body.length} / {MESSAGE_MAX_LENGTH}
							</span>
						</div>
					</div>
					<CredenzaFooter>
						<Button
							onClick={() => onOpenChange(false)}
							type="button"
							variant="ghost"
						>
							Cancel
						</Button>
						<Button disabled={sending || !body.trim()} type="submit">
							{sending ? "Sending…" : "Send"}
						</Button>
					</CredenzaFooter>
				</form>
			</CredenzaContent>
		</Credenza>
	);
}

/**
 * The Message button of a profile. It opens the conversation the two people
 * already have, or a dialog for the first message. A visitor signs up first,
 * and it opens after. It is left out when this person cannot be written to.
 */
export function MessageButton({
	handle,
	name,
	signedInHint,
}: {
	handle: string;
	name: string;
	signedInHint: boolean;
}) {
	const { signedIn } = useViewer(signedInHint);
	const router = useRouter();
	const [contact, setContact] = useState<MessageContact | null>(null);
	const [asking, setAsking] = useState(false);
	const [open, setOpen] = useState(false);
	const path = contactApiPath(handle);
	const pathname = usePathname() ?? "/";
	const offered = useOpenOffer();

	useEffect(() => {
		if (!signedIn) {
			return;
		}
		let live = true;
		apiGet<MessageContact>(path)
			.then((next) => {
				if (live) {
					setContact(next);
				}
			})
			.catch(() => {
				// The button asks again when it is pressed.
			});
		return () => {
			live = false;
		};
	}, [path, signedIn]);

	async function start(welcome?: string) {
		setAsking(true);
		try {
			const now = contact ?? (await apiGet<MessageContact>(path));
			setContact(now);
			if (now.conversationId) {
				router.push(conversationPath(now.conversationId));
			} else if (now.send === "unverified") {
				toast.error("Confirm your email address to send messages.", {
					action: {
						label: "Open account",
						onClick: () => router.push("/account"),
					},
				});
			} else if (now.send === "yes") {
				setOpen(true);
				if (welcome) {
					toast.success(welcome);
				}
			} else {
				toast.error(REFUSED);
			}
		} catch (error) {
			toast.error(messageError(error, "Could not open messages. Try again."));
		} finally {
			setAsking(false);
		}
	}

	// Pressed before they had an account: it opens now.
	const startNow = useRef(start);
	startNow.current = start;
	useEffect(() => {
		if (!(offered && signedIn)) {
			return;
		}
		const isThisOne = (
			action: OpenAction
		): action is Extract<OpenAction, { do: "message" }> =>
			action.do === "message" && action.handle === handle;
		const action = takeOpen(isThisOne, pathname);
		if (action) {
			startNow.current(pendingActionCopy(action).done);
		}
	}, [handle, offered, pathname, signedIn]);

	if (!signedIn) {
		const profile = `/people/${encodeURIComponent(handle)}`;
		return (
			<Link
				className={SECONDARY_ACTION}
				href={signUpHref(profile)}
				onClick={() => rememberAction({ do: "message", handle, name }, profile)}
			>
				<Mail aria-hidden="true" className="size-4" />
				Message
			</Link>
		);
	}
	if (contact?.send === "closed" && !contact.conversationId) {
		return null;
	}

	return (
		<>
			<button
				className={SECONDARY_ACTION}
				disabled={asking}
				onClick={() => start()}
				type="button"
			>
				<Mail aria-hidden="true" className="size-4" />
				Message
			</button>
			<FirstMessageDialog
				handle={handle}
				name={name}
				onOpenChange={setOpen}
				open={open}
			/>
		</>
	);
}
