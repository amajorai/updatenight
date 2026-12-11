"use client";

import {
	SHARED_STACK_DESCRIPTION_MAX,
	SHARED_STACK_TITLE_MAX,
} from "@updatenight/types/stack";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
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
