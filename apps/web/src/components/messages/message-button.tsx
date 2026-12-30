"use client";

import {
	MESSAGE_MAX_LENGTH,
	type MessageContact,
	type SentMessage,
} from "@updatenight/types";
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
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { loginHref } from "@/src/components/community/thread/thread-model";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { apiGet, apiPost } from "@/src/lib/api";
import { ApiError } from "@/src/lib/api-error";
import { conversationPath, messageError } from "@/src/lib/messages";
import { useViewer } from "@/src/lib/use-viewer";

const REFUSED = "You can't message this person right now.";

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
	const [sending, setSending] = useState(false);
	// One id for this message, so trying again never sends it twice. A changed
	// text is another message and gets another id.
	const [clientId, setClientId] = useState<string | null>(null);

	async function send(event: FormEvent) {
		event.preventDefault();
		if (sending || !body.trim()) {
			return;
		}
		const id = clientId ?? crypto.randomUUID();
		setClientId(id);
		setSending(true);
		try {
			const sent = await apiPost<SentMessage>("/api/messages/conversations", {
				body,
				clientId: id,
				handle,
			});
			// It stays open until the conversation is there. Closed first, a phone's
			// sheet takes its Back step off the history, and that Back can undo the
			// page change.
			router.push(conversationPath(sent.conversationId));
		} catch (error) {
			const refused =
				error instanceof ApiError &&
				(error.status === 403 || error.status === 404);
			toast.error(
				refused ? REFUSED : messageError(error, "Not sent. Try again.")
			);
			setSending(false);
		}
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
					<label className="block">
						<span className="sr-only">Your message</span>
						<textarea
							className="block max-h-[30dvh] min-h-28 w-full resize-y rounded-2xl bg-frame px-3.5 py-2.5 text-[15px] outline-none placeholder:text-foreground/40 focus-visible:ring-2 focus-visible:ring-ring"
							maxLength={MESSAGE_MAX_LENGTH}
							onChange={(event) => {
								setBody(event.target.value);
								setClientId(null);
							}}
							placeholder="Write a message"
							value={body}
						/>
						<span className="mt-1 block text-right text-[12.5px] text-foreground/50 tabular-nums">
							{body.length} / {MESSAGE_MAX_LENGTH}
						</span>
					</label>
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
 * already have, or a dialog for the first message. A visitor is sent to sign
 * in. It is left out when this person cannot be written to.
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
	const path = `/api/messages/with/${encodeURIComponent(handle)}`;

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

	if (!signedIn) {
		return (
			<Link
				className={SECONDARY_ACTION}
				href={loginHref(`/people/${encodeURIComponent(handle)}`)}
			>
				<Mail aria-hidden="true" className="size-4" />
				Message
			</Link>
		);
	}
	if (contact?.send === "closed" && !contact.conversationId) {
		return null;
	}

	async function start() {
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
			} else {
				toast.error(REFUSED);
			}
		} catch (error) {
			toast.error(messageError(error, "Could not open messages. Try again."));
		} finally {
			setAsking(false);
		}
	}

	return (
		<>
			<button
				className={SECONDARY_ACTION}
				disabled={asking}
				onClick={start}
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
