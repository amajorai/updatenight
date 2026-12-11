"use client";

import {
	type SharedStackItemInput,
	type SharedStackSummary,
	sharedStackPath,
} from "@updatenight/types/stack";
import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { ArrowUpRight, Lock } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { apiPost } from "@/src/lib/api";
import {
	defaultStackTitle,
	stackErrorMessage,
	stackItemCount,
	stackShareText,
} from "@/src/lib/shared-stacks";
import { ListedField, StackFields } from "./stack-fields";
import { StackLinkPanel } from "./stack-link";

/**
 * "Share stack" on the Stack page: name the stack, make its public link,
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
	/** The selected Stack items, as the entries they stand for. */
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

	async function create(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving || !title.trim()) {
			return;
		}
		setSaving(true);
		setError("");
		try {
			const stack = await apiPost<SharedStackSummary>("/api/stacks", {
				description,
				items,
				listed,
				title,
			});
			setCreated(stack);
			onCreated(stack);
		} catch (caught) {
			setError(stackErrorMessage(caught, "Could not create the link."));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent className="gap-5">
				{created ? (
					<>
						<DialogHeader>
							<DialogTitle>Your stack is shared</DialogTitle>
							<DialogDescription>
								Anyone with this link can see {created.title} and add its{" "}
								{created.itemCount === 1 ? "item" : "items"} to their own Stack.
								{created.listed && " It is in the Stacks directory too."}
							</DialogDescription>
						</DialogHeader>
						<StackLinkPanel
							id={created.id}
							text={stackShareText({
								itemCount: created.itemCount,
								ownerName: ownerName || "me",
								title: created.title,
							})}
							title={created.title}
						/>
						<DialogFooter>
							<DialogClose render={<Button variant="ghost" />}>
								Done
							</DialogClose>
							<Link
								className={buttonVariants()}
								href={sharedStackPath(created.id)}
							>
								Open page
								<ArrowUpRight aria-hidden="true" className="size-4" />
							</Link>
						</DialogFooter>
					</>
				) : (
					<form className="grid gap-5" onSubmit={create}>
						<DialogHeader>
							<DialogTitle>Share your stack</DialogTitle>
							<DialogDescription>
								Make a public page with the {stackItemCount(items.length)} you
								selected. Anyone who opens it can add them to their own Stack.
							</DialogDescription>
						</DialogHeader>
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
						<DialogFooter>
							<Button disabled={saving || !title.trim()} type="submit">
								{saving ? "Creating link..." : "Create link"}
							</Button>
						</DialogFooter>
					</form>
				)}
			</DialogContent>
		</Dialog>
	);
}
