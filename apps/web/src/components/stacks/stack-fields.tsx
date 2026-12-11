"use client";

import {
	SHARED_STACK_DESCRIPTION_MAX,
	SHARED_STACK_TITLE_MAX,
} from "@updatenight/types/stack";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { Switch } from "@updatenight/ui/components/switch";
import { Textarea } from "@updatenight/ui/components/textarea";
import { useId } from "react";

/** The title and description of a shared stack, as its two form fields. */
export function StackFields({
	description,
	onDescriptionChange,
	onTitleChange,
	title,
}: {
	description: string;
	onDescriptionChange: (value: string) => void;
	onTitleChange: (value: string) => void;
	title: string;
}) {
	const id = useId();
	return (
		<>
			<div className="grid gap-2">
				<Label htmlFor={`${id}-title`}>Title</Label>
				<Input
					autoComplete="off"
					id={`${id}-title`}
					maxLength={SHARED_STACK_TITLE_MAX}
					onChange={(event) => onTitleChange(event.target.value)}
					required
					value={title}
				/>
			</div>
			<div className="grid gap-2">
				<Label htmlFor={`${id}-description`}>
					Description
					<span className="font-normal text-muted-foreground">Optional</span>
				</Label>
				<Textarea
					className="min-h-20"
					id={`${id}-description`}
					maxLength={SHARED_STACK_DESCRIPTION_MAX}
					onChange={(event) => onDescriptionChange(event.target.value)}
					placeholder="What is this stack for?"
					value={description}
				/>
			</div>
		</>
	);
}

/**
 * Whether the stack shows in the Stacks directory. Off, only people with the
 * link find it.
 */
export function ListedField({
	listed,
	onListedChange,
}: {
	listed: boolean;
	onListedChange: (value: boolean) => void;
}) {
	const id = useId();
	return (
		<div className="flex items-start justify-between gap-4">
			<div className="grid gap-1">
				<Label htmlFor={`${id}-listed`}>Show in the Stacks directory</Label>
				<p
					className="text-[13px] text-muted-foreground leading-snug"
					id={`${id}-listed-hint`}
				>
					{listed
						? "Anyone can find it on the Stacks page."
						: "Only people with the link can see it."}
				</p>
			</div>
			<Switch
				aria-describedby={`${id}-listed-hint`}
				checked={listed}
				className="mt-0.5"
				id={`${id}-listed`}
				onCheckedChange={(checked) => onListedChange(checked)}
			/>
		</div>
	);
}
