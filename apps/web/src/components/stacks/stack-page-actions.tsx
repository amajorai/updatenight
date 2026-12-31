"use client";

import type { SharedStackSummary } from "@updatenight/types/stack";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { ArrowRight, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import {
	PRIMARY_ACTION,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { apiDelete, apiPatch } from "@/src/lib/api";
import type { NewCatalogCartItem } from "@/src/lib/catalog-cart";
import {
	addAllMessage,
	planAddAll,
	stackDetailChanges,
	stackErrorMessage,
} from "@/src/lib/shared-stacks";
import { YOUR_STACK_PATH } from "@/src/lib/stack-redirects";
import { ListedField, StackFields } from "./stack-fields";

/**
 * "Add all to your stack" on a shared stack: puts every item the catalog still
 * lists into the visitor's own stack, leaves the ones already there, and then
 * becomes the way to that stack. Nothing is drawn for a stack with no listed
 * item.
 */
export function AddAllToStack({ items }: { items: NewCatalogCartItem[] }) {
	const router = useRouter();
	const { addItem, hydrated, items: cart } = useCatalogCart();
	const plan = useMemo(() => planAddAll(items, cart), [items, cart]);

	if (items.length === 0) {
		return null;
	}
	if (hydrated && plan.add.length === 0 && plan.noRoom === 0) {
		return (
			<Link className={PRIMARY_ACTION} href={YOUR_STACK_PATH}>
				Open your stack
				<ArrowRight aria-hidden="true" className="size-4" />
			</Link>
		);
	}
	return (
		<button
			className={PRIMARY_ACTION}
			disabled={!hydrated}
			onClick={() => {
				for (const item of plan.add) {
					addItem(item);
				}
				const message = addAllMessage(plan);
				if (plan.add.length > 0) {
					toast.success(message, {
						action: {
							label: "Open",
							onClick: () => router.push(YOUR_STACK_PATH),
						},
					});
				} else {
					toast.error(message);
				}
			}}
			type="button"
		>
			<Plus aria-hidden="true" className="size-4" />
			Add all to your stack
		</button>
	);
}

/** Edit and Delete on a shared stack, for the person who shared it. */
export function StackOwnerActions({
	description,
	id,
	listed,
	title,
}: {
	description: string;
	id: string;
	listed: boolean;
	title: string;
}) {
	const router = useRouter();
	const { confirm, dialog } = useConfirm();
	const [editing, setEditing] = useState(false);
	// A new form for every opening, so it starts from what the page shows.
	const [round, setRound] = useState(0);
	const [deleting, setDeleting] = useState(false);

	async function remove() {
		const confirmed = await confirm({
			actionLabel: "Delete stack",
			description:
				"Its link stops working for everyone. Your own stack is not changed.",
			destructive: true,
			title: `Delete ${title}?`,
		});
		if (!confirmed) {
			return;
		}
		setDeleting(true);
		try {
			await apiDelete(`/api/stacks/${id}`);
			toast.success("Shared stack deleted.");
			router.replace(YOUR_STACK_PATH);
		} catch (error) {
			toast.error(stackErrorMessage(error, "Could not delete the stack."));
			setDeleting(false);
		}
	}

	return (
		<>
			<button
				className={SECONDARY_ACTION}
				onClick={() => {
					setRound((value) => value + 1);
					setEditing(true);
				}}
				type="button"
			>
				<Pencil aria-hidden="true" className="size-3.5" />
				Edit
			</button>
			<button
				className={SECONDARY_ACTION}
				disabled={deleting}
				onClick={remove}
				type="button"
			>
				<Trash2 aria-hidden="true" className="size-3.5" />
				Delete
			</button>
			<EditStackDialog
				description={description}
				id={id}
				key={round}
				listed={listed}
				onOpenChange={setEditing}
				onSaved={() => {
					setEditing(false);
					router.refresh();
				}}
				open={editing}
				title={title}
			/>
			{dialog}
		</>
	);
}

function EditStackDialog({
	description: savedDescription,
	id,
	listed: savedListed,
	onOpenChange,
	onSaved,
	open,
	title: savedTitle,
}: {
	description: string;
	id: string;
	listed: boolean;
	onOpenChange: (open: boolean) => void;
	onSaved: () => void;
	open: boolean;
	title: string;
}) {
	const [title, setTitle] = useState(savedTitle);
	const [description, setDescription] = useState(savedDescription);
	const [listed, setListed] = useState(savedListed);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (saving || !title.trim()) {
			return;
		}
		const changes = stackDetailChanges(
			{
				description: savedDescription,
				listed: savedListed,
				title: savedTitle,
			},
			{ description, listed, title }
		);
		if (!changes) {
			onOpenChange(false);
			return;
		}
		setSaving(true);
		setError("");
		try {
			await apiPatch<SharedStackSummary>(`/api/stacks/${id}`, changes);
			toast.success("Shared stack updated.");
			onSaved();
		} catch (caught) {
			setError(stackErrorMessage(caught, "Could not save the changes."));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-5">
				<form className="grid gap-5" onSubmit={save}>
					<CredenzaHeader>
						<CredenzaTitle>Edit shared stack</CredenzaTitle>
						<CredenzaDescription>
							The link stays the same. To change the items, use Update from your
							stack on Your stack.
						</CredenzaDescription>
					</CredenzaHeader>
					<StackFields
						description={description}
						onDescriptionChange={setDescription}
						onTitleChange={setTitle}
						title={title}
					/>
					<ListedField listed={listed} onListedChange={setListed} />
					{error && (
						<p className="text-[13px] text-destructive" role="alert">
							{error}
						</p>
					)}
					<CredenzaFooter>
						<Button disabled={saving || !title.trim()} type="submit">
							{saving ? "Saving..." : "Save changes"}
						</Button>
					</CredenzaFooter>
				</form>
			</CredenzaContent>
		</Credenza>
	);
}
