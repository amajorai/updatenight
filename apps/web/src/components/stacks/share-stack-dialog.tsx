"use client";

import {
	type SharedStackItemInput,
	type SharedStackSummary,
	sharedStackPath,
} from "@updatenight/types/stack";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { ArrowUpRight, Lock } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { shareStack } from "@/src/lib/share-stack";
import {
	defaultStackTitle,
	leftOutMessage,
	stackErrorMessage,
	stackItemCount,
	stackShareText,
} from "@/src/lib/shared-stacks";
import { ListedField, StackFields } from "./stack-fields";
import { StackLinkPanel } from "./stack-link";

/**
 * "Share as a page" on Your stack: name the stack, make its public link,
 * then pass the link on. Mount it with a new `key` each time it opens, so it
 * starts from the default title again.
 */
export function ShareStackDialog({
	items,
	onCreated,
	onOpenChange,
	open,
	ownerName,
}: {
	/** The selected stack items, as the entries they stand for. */
	items: SharedStackItemInput[];
	onCreated: (stack: SharedStackSummary) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	ownerName: string | null | undefined;
}) {
	const [title, setTitle] = useState(() => defaultStackTitle(ownerName));
	const [description, setDescription] = useState("");
	const [listed, setListed] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [created, setCreated] = useState<SharedStackSummary | null>(null);
	const [leftOut, setLeftOut] = useState("");

	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving || !title.trim()) {
			return;
		}
		setSaving(true);
		setError("");
		try {
			const stack = await shareStack({ description, items, listed, title });
			setLeftOut(leftOutMessage(items.length, stack.itemCount));
			setCreated(stack);
			onCreated(stack);
		} catch (caught) {
			setError(stackErrorMessage(caught, "Could not create the link."));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-5">
				{created ? (
					<>
						<CredenzaHeader>
							<CredenzaTitle>Your stack is shared</CredenzaTitle>
							<CredenzaDescription>
								Anyone with this link can see {created.title} and add its{" "}
								{created.itemCount === 1 ? "item" : "items"} to their own stack.
								{created.listed && " It is listed in All stacks too."}
							</CredenzaDescription>
						</CredenzaHeader>
						{leftOut && (
							<p className="text-[13px] text-muted-foreground" role="status">
								{leftOut}
							</p>
						)}
						<StackLinkPanel
							id={created.id}
							text={stackShareText({
								itemCount: created.itemCount,
								ownerName: ownerName || "me",
								title: created.title,
							})}
							title={created.title}
						/>
						<CredenzaFooter>
							<CredenzaClose render={<Button variant="ghost" />}>
								Done
							</CredenzaClose>
							<Link
								className={buttonVariants()}
								href={sharedStackPath(created.id)}
							>
								Open page
								<ArrowUpRight aria-hidden="true" className="size-4" />
							</Link>
						</CredenzaFooter>
					</>
				) : (
					<form className="grid gap-5" onSubmit={create}>
						<CredenzaHeader>
							<CredenzaTitle>Share your stack</CredenzaTitle>
							<CredenzaDescription>
								Make a public page with the {stackItemCount(items.length)} you
								selected. Anyone who opens it can add them to their own stack.
							</CredenzaDescription>
						</CredenzaHeader>
						<StackFields
							description={description}
							onDescriptionChange={setDescription}
							onTitleChange={setTitle}
							title={title}
						/>
						<ListedField listed={listed} onListedChange={setListed} />
						<p className="flex items-start gap-2 text-[13px] text-muted-foreground leading-snug">
							<Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
							Your private instructions are not shared. They stay in this
							browser.
						</p>
						{error && (
							<p className="text-[13px] text-destructive" role="alert">
								{error}
							</p>
						)}
						<CredenzaFooter>
							<Button disabled={saving || !title.trim()} type="submit">
								{saving ? "Creating link..." : "Create link"}
							</Button>
						</CredenzaFooter>
					</form>
				)}
			</CredenzaContent>
		</Credenza>
	);
}
