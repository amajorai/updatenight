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
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import { type FormEvent, type RefObject, useId, useState } from "react";
import { webAddress } from "@/src/lib/article-edits";
import { isImageLink } from "@/src/lib/articles";

export type LinkKind = "cover" | "link" | "picture";

const COPY: Record<
	LinkKind,
	{ action: string; description: string; title: string; words: string | null }
> = {
	cover: {
		action: "Use as cover",
		description:
			"Paste the link of a picture that is online already. It shows at the top of the article and on its card.",
		title: "Cover picture",
		words: null,
	},
	link: {
		action: "Add link",
		description: "Paste the address of the page you want to link to.",
		title: "Add a link",
		words: "Text to show",
	},
	picture: {
		action: "Add picture",
		description: "Paste the link of a picture that is online already.",
		title: "Add a picture",
		words: "What the picture shows",
	},
};

/** The address as it is kept, or why it cannot be used. */
function checked(kind: LinkKind, value: string) {
	const address = webAddress(value);
	if (!address) {
		return { error: "That is not a web address." };
	}
	if (kind !== "link" && !isImageLink(address)) {
		return { error: "The link of a picture has to start with https." };
	}
	return { address };
}

function LinkForm({
	initialWords,
	kind,
	onCancel,
	onDone,
}: {
	initialWords: string;
	kind: LinkKind;
	onCancel: () => void;
	onDone: (address: string, words: string) => void;
}) {
	const id = useId();
	const copy = COPY[kind];
	const [value, setValue] = useState("");
	const [words, setWords] = useState(initialWords);
	const [error, setError] = useState<string | null>(null);

	function submit(event: FormEvent) {
		event.preventDefault();
		const result = checked(kind, value);
		if (result.address) {
			onDone(result.address, words);
			return;
		}
		setError(result.error ?? null);
	}

	return (
		<form className="flex flex-col gap-4" noValidate onSubmit={submit}>
			<div className="flex flex-col gap-2">
				<Label htmlFor={`${id}-address`}>
					{kind === "link" ? "Address" : "Link of the picture"}
				</Label>
				<Input
					aria-describedby={error ? `${id}-error` : undefined}
					aria-invalid={error !== null}
					autoCapitalize="none"
					autoComplete="off"
					id={`${id}-address`}
					inputMode="url"
					inputSize="lg"
					onChange={(event) => {
						setValue(event.target.value);
						setError(null);
					}}
					placeholder="https://"
					spellCheck={false}
					type="url"
					value={value}
				/>
				{error && (
					<p
						className="text-[13px] text-destructive"
						id={`${id}-error`}
						role="alert"
					>
						{error}
					</p>
				)}
			</div>
			{copy.words && (
				<div className="flex flex-col gap-2">
					<Label htmlFor={`${id}-words`}>{copy.words}</Label>
					<Input
						autoComplete="off"
						id={`${id}-words`}
						inputSize="lg"
						maxLength={200}
						onChange={(event) => setWords(event.target.value)}
						value={words}
					/>
					{kind === "picture" && (
						<p className="text-[13px] text-foreground/60">
							Read aloud to people who cannot see the picture.
						</p>
					)}
				</div>
			)}
			<CredenzaFooter>
				<Button onClick={onCancel} type="button" variant="ghost">
					Cancel
				</Button>
				<Button type="submit">{copy.action}</Button>
			</CredenzaFooter>
		</form>
	);
}

/** Asks for the address of a link or a picture. A drawer on phones. */
export function ArticleLinkDialog({
	finalFocus,
	initialWords,
	kind,
	onDone,
	onOpenChange,
	open,
	round,
}: {
	finalFocus?: RefObject<HTMLElement | null>;
	/** The words that were selected. */
	initialWords: string;
	kind: LinkKind;
	onDone: (address: string, words: string) => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** Another number for every opening, so the form starts empty. */
	round: number;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent className="gap-4 sm:max-w-md" finalFocus={finalFocus}>
				<CredenzaHeader>
					<CredenzaTitle>{COPY[kind].title}</CredenzaTitle>
					<CredenzaDescription>{COPY[kind].description}</CredenzaDescription>
				</CredenzaHeader>
				<LinkForm
					initialWords={initialWords}
					key={round}
					kind={kind}
					onCancel={() => onOpenChange(false)}
					onDone={onDone}
				/>
			</CredenzaContent>
		</Credenza>
	);
}
