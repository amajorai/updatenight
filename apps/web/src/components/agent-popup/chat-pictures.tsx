"use client";

import { cn } from "@updatenight/ui/lib/utils";
import type { UIMessage } from "ai";
import { ImageOff, ImagePlus, X } from "lucide-react";
import { useContext, useMemo, useRef, useState } from "react";
import { apiBase } from "@/src/lib/api-base";
import {
	MediaLightbox,
	useViewerHandle,
	ViewerTrigger,
} from "../media-lightbox/media-lightbox";
import {
	messagePictures,
	type PendingPicture,
	PICTURE_TYPES,
} from "./chat-picture-rules";
import { ChatPicturesContext } from "./use-chat-pictures";

/** The button in the field that picks pictures. Absent while they are off. */
export function AddPictureButton() {
	const context = useContext(ChatPicturesContext);
	const input = useRef<HTMLInputElement>(null);
	if (!context?.enabled) {
		return null;
	}
	return (
		<>
			<button
				aria-label="Add pictures"
				className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={() => input.current?.click()}
				type="button"
			>
				<ImagePlus aria-hidden="true" className="size-[18px]" />
			</button>
			<input
				accept={PICTURE_TYPES.join(",")}
				aria-label="Pictures to add"
				className="hidden"
				multiple
				onChange={(event) => {
					context.add(Array.from(event.target.files ?? []));
					// The same file can be picked again after it was removed.
					event.target.value = "";
				}}
				ref={input}
				type="file"
			/>
		</>
	);
}

function PendingThumb({
	onRemove,
	picture,
	position,
}: {
	onRemove: () => void;
	picture: PendingPicture;
	position: number;
}) {
	// A damaged file has no thumbnail.
	const [unreadable, setUnreadable] = useState(false);
	const failed = picture.status === "failed" && "ring-2 ring-destructive";
	const veil = picture.status === "uploading" ? 1 - picture.progress : 0;
	return (
		<li
			aria-busy={picture.status === "uploading"}
			className="relative size-14 shrink-0"
		>
			{unreadable ? (
				<span
					className={cn(
						"flex size-full items-center justify-center rounded-xl bg-muted text-muted-foreground",
						failed
					)}
				>
					<ImageOff aria-hidden="true" className="size-5" />
					<span className="sr-only">{`${position}: ${picture.name}`}</span>
				</span>
			) : (
				// biome-ignore lint/performance/noImgElement: a local preview of the picked file
				// biome-ignore lint/a11y/noNoninteractiveElementInteractions: hears that the file cannot be drawn
				<img
					alt={`${position}: ${picture.name}`}
					className={cn(
						"size-full rounded-xl bg-muted object-cover",
						failed && "opacity-50",
						failed
					)}
					height={56}
					onError={() => setUnreadable(true)}
					src={picture.preview}
					width={56}
				/>
			)}
			<span
				aria-hidden="true"
				className="absolute inset-x-0 top-0 rounded-xl bg-background/70 transition-[height] duration-150 ease-out motion-reduce:transition-none"
				style={{ height: `${Math.round(veil * 100)}%` }}
			/>
			<button
				aria-label={`Remove picture ${position}`}
				className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-foreground text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
				onClick={onRemove}
				type="button"
			>
				<X aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
			</button>
		</li>
	);
}

/** Above the field: the pictures of the next message, and what went wrong. */
export function PictureStrip() {
	const context = useContext(ChatPicturesContext);
	if (!context?.enabled) {
		return null;
	}
	const { dropping, pictures, problem, remove } = context;
	const problems = [
		problem,
		...pictures.map((picture) =>
			picture.status === "failed" ? picture.error : null
		),
	].filter((text) => text !== null);
	return (
		<>
			{pictures.length > 0 ? (
				<ul className="flex flex-wrap gap-2.5 pt-1.5 pb-2">
					{pictures.map((picture, index) => (
						<PendingThumb
							key={picture.key}
							onRemove={() => remove(picture.key)}
							picture={picture}
							position={index + 1}
						/>
					))}
				</ul>
			) : null}
			{problems.length > 0 ? (
				<p className="pb-2 text-[13px] text-destructive" role="alert">
					{[...new Set(problems)].join(" ")}
				</p>
			) : null}
			{dropping ? (
				<p className="pb-2 text-[13px] text-muted-foreground">
					Drop to add your pictures.
				</p>
			) : null}
		</>
	);
}

/** The pictures of a sent message; a click opens them in the viewer. */
export function MessagePictures({ message }: { message: UIMessage }) {
	const handle = useViewerHandle();
	const items = useMemo(() => messagePictures(message, apiBase()), [message]);
	if (items.length === 0) {
		return null;
	}
	const single = items.length === 1;
	return (
		<div className="ms-[70px] flex flex-wrap justify-end gap-1.5">
			{items.map((item) => (
				<ViewerTrigger
					aria-label={`Open ${item.alt.toLowerCase()}`}
					className="overflow-hidden rounded-[14px] bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
					handle={handle}
					itemId={item.id}
					key={item.id}
				>
					{({ imageRef }) => (
						// biome-ignore lint/performance/noImgElement: a private picture, which only the member's own session can load
						<img
							alt={item.alt}
							className={
								single
									? "block h-auto max-h-56 w-auto max-w-full object-contain"
									: "block size-24 object-cover"
							}
							height={item.height}
							loading="lazy"
							ref={imageRef}
							src={item.src}
							width={item.width}
						/>
					)}
				</ViewerTrigger>
			))}
			<MediaLightbox handle={handle} items={items} />
		</div>
	);
}
