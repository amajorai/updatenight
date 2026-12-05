"use client";

import type { KeyboardEvent } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { type PendingPhoto, PHOTO_ALT_MAX_LENGTH } from "./photo-rules";
import { PhotoThumb } from "./photo-thumb";

/** The description of one photo, opened from its thumbnail. */
function AltEditor({
	id,
	onAlt,
	onDone,
	photo,
	position,
}: {
	id: string;
	onAlt: (alt: string) => void;
	onDone: () => void;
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
			onDone();
		}
	}

	return (
		<div className="mt-2 flex items-center gap-2" id={id}>
			<label className="sr-only" htmlFor={inputId}>
				Description of photo {position}, for people who cannot see it
			</label>
			<input
				className="h-9 min-w-0 flex-1 rounded-full bg-background px-3.5 text-[13.5px] outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring"
				id={inputId}
				maxLength={PHOTO_ALT_MAX_LENGTH}
				onChange={(event) => onAlt(event.target.value)}
				onKeyDown={key}
				placeholder={`Describe photo ${position} (optional)`}
				ref={input}
				value={photo.alt}
			/>
			<button
				className="h-9 shrink-0 rounded-full px-3.5 font-medium text-[13.5px] text-foreground/70 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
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
 * description of the one opened, then what went wrong, if anything.
 */
export function PhotoStrip({
	onAlt,
	onRemove,
	photos,
	problem,
}: {
	onAlt: (key: string, alt: string) => void;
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
					id={editorId}
					key={edited.key}
					onAlt={(alt) => onAlt(edited.key, alt)}
					onDone={() => setEditing(null)}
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
					className="mt-2 text-[13px] text-rose-600 leading-snug"
					key={photo.key}
					role="alert"
				>
					{photo.name}: {photo.error}
				</p>
			))}
			{problem && (
				<p className="mt-2 text-[13px] text-rose-600 leading-snug" role="alert">
					{problem}
				</p>
			)}
		</div>
	);
}
