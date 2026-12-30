"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { type PendingPhoto, PHOTO_ALT_MAX_LENGTH } from "./photo-rules";
import { PhotoThumb } from "./photo-thumb";

/** Moves the photo one place; it stays where it is at the end of the row. */
function MoveButton({
	disabled,
	onMove,
	position,
	step,
}: {
	disabled: boolean;
	onMove: (step: -1 | 1) => void;
	position: number;
	step: -1 | 1;
}) {
	const Icon = step === -1 ? ChevronLeft : ChevronRight;
	return (
		<button
			// Not `disabled`, which would take the focus away at the last place.
			aria-disabled={disabled}
			aria-label={`Move photo ${position} ${step === -1 ? "left" : "right"}`}
			className={cn(
				"flex size-9 shrink-0 items-center justify-center rounded-full text-foreground/70 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
				disabled ? "opacity-30" : "hover:bg-muted hover:text-foreground"
			)}
			onClick={() => !disabled && onMove(step)}
			type="button"
		>
			<Icon aria-hidden="true" className="size-4" />
		</button>
	);
}

/** The description and the place of one photo, opened from its thumbnail. */
function AltEditor({
	count,
	id,
	onAlt,
	onDone,
	onMove,
	photo,
	position,
}: {
	/** How many photos the post holds. */
	count: number;
	id: string;
	onAlt: (alt: string) => void;
	onDone: () => void;
	onMove: (step: -1 | 1) => void;
	photo: PendingPhoto;
	position: number;
}) {
	const input = useRef<HTMLInputElement | null>(null);
	const inputId = useId();

	// Opening it is asking to type, so the field takes the cursor.
	useEffect(() => {
		input.current?.focus();
	}, []);

	function key(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing || event.keyCode === 229) {
			return;
		}
		if (event.key === "Enter" || event.key === "Escape") {
			event.preventDefault();
			// Escape ends the description, not the dialog it may be in.
			event.stopPropagation();
			onDone();
		}
	}

	return (
		<div
			className="mt-2 flex items-center justify-end gap-2 max-sm:flex-wrap"
			id={id}
		>
			<label className="sr-only" htmlFor={inputId}>
				Description of photo {position}, for people who cannot see it
			</label>
			<input
				className="h-9 min-w-0 flex-1 rounded-full bg-muted px-3.5 text-[13.5px] outline-none placeholder:text-foreground/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:basis-full"
				id={inputId}
				maxLength={PHOTO_ALT_MAX_LENGTH}
				onChange={(event) => onAlt(event.target.value)}
				onKeyDown={key}
				placeholder={`Describe photo ${position} (optional)`}
				ref={input}
				value={photo.alt}
			/>
			{count > 1 && (
				<div className="-mx-1 flex shrink-0">
					<MoveButton
						disabled={position === 1}
						onMove={onMove}
						position={position}
						step={-1}
					/>
					<MoveButton
						disabled={position === count}
						onMove={onMove}
						position={position}
						step={1}
					/>
				</div>
			)}
			<button
				className="h-9 shrink-0 rounded-full px-3.5 font-medium text-[13.5px] text-foreground/70 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={onDone}
				type="button"
			>
				Done
			</button>
		</div>
	);
}

/**
 * The photos of the post being written, in one row under the text, then the
 * description and place of the one opened, then what went wrong, if anything.
 */
export function PhotoStrip({
	onAlt,
	onMove,
	onRemove,
	photos,
	problem,
}: {
	onAlt: (key: string, alt: string) => void;
	onMove: (key: string, step: -1 | 1) => void;
	onRemove: (key: string) => void;
	photos: readonly PendingPhoto[];
	problem: string | null;
}) {
	const [editing, setEditing] = useState<string | null>(null);
	const editorId = useId();
	if (photos.length === 0 && !problem) {
		return null;
	}
	const index = photos.findIndex((photo) => photo.key === editing);
	const edited = photos[index];
	const failed = photos.flatMap((photo) =>
		photo.status === "failed"
			? [{ error: photo.error, key: photo.key, name: photo.name }]
			: []
	);

	return (
		<div className="mt-3">
			{photos.length > 0 && (
				<ul
					aria-label="Photos in this post"
					className="flex gap-2 pt-1.5 pr-1.5"
				>
					{photos.map((photo, position) => (
						<PhotoThumb
							editing={photo.key === editing}
							editorId={editorId}
							key={photo.key}
							onEdit={() =>
								setEditing((current) =>
									current === photo.key ? null : photo.key
								)
							}
							onRemove={() => onRemove(photo.key)}
							photo={photo}
							position={position + 1}
						/>
					))}
				</ul>
			)}
			{edited && (
				<AltEditor
					count={photos.length}
					id={editorId}
					key={edited.key}
					onAlt={(alt) => onAlt(edited.key, alt)}
					onDone={() => setEditing(null)}
					onMove={(step) => onMove(edited.key, step)}
					photo={edited}
					position={index + 1}
				/>
			)}
			<div aria-live="polite" className="sr-only">
				{photos.some((photo) => photo.status === "uploading")
					? "Uploading photos"
					: ""}
			</div>
			{failed.map((photo) => (
				<p
					className="mt-2 text-[13px] text-destructive leading-snug"
					key={photo.key}
					role="alert"
				>
					{photo.name}: {photo.error}
				</p>
			))}
			{problem && (
				<p
					className="mt-2 text-[13px] text-destructive leading-snug"
					role="alert"
				>
					{problem}
				</p>
			)}
		</div>
	);
}
