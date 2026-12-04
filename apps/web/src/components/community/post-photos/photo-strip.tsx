"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { CircleAlert, LoaderCircle, X } from "lucide-react";
import { useId } from "react";
import { type PendingPhoto, PHOTO_ALT_MAX_LENGTH } from "./photo-rules";

function PhotoItem({
	onAlt,
	onRemove,
	photo,
}: {
	onAlt: (key: string, alt: string) => void;
	onRemove: (key: string) => void;
	photo: PendingPhoto;
}) {
	const altId = useId();
	return (
		<li className="flex min-w-0 items-center gap-2.5 rounded-xl bg-background p-1.5">
			<div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-frame">
				{/* biome-ignore lint/performance/noImgElement: a local preview of the picked file, before it has a public address */}
				<img
					alt=""
					className={cn(
						"size-full object-cover",
						photo.status !== "ready" && "opacity-45"
					)}
					height={56}
					src={photo.preview}
					width={56}
				/>
				{photo.status === "uploading" && (
					<span className="absolute inset-0 grid place-items-center text-foreground/70">
						<LoaderCircle
							aria-hidden="true"
							className="size-4 animate-spin motion-reduce:animate-none"
						/>
					</span>
				)}
				{photo.status === "failed" && (
					<span className="absolute inset-0 grid place-items-center text-rose-600">
						<CircleAlert aria-hidden="true" className="size-4" />
					</span>
				)}
			</div>
			<div className="min-w-0 flex-1">
				{photo.status === "failed" ? (
					<p
						className="px-1.5 text-[12.5px] text-rose-600 leading-snug"
						role="alert"
					>
						{photo.error}
					</p>
				) : (
					<>
						<label className="sr-only" htmlFor={altId}>
							Describe {photo.name} for people who cannot see it
						</label>
						<input
							className="h-8 w-full min-w-0 rounded-md bg-transparent px-1.5 text-[13.5px] outline-none placeholder:text-foreground/35 focus-visible:ring-2 focus-visible:ring-ring"
							id={altId}
							maxLength={PHOTO_ALT_MAX_LENGTH}
							onChange={(event) => onAlt(photo.key, event.target.value)}
							placeholder="Alt text (optional)"
							value={photo.alt}
						/>
						<p
							aria-live="polite"
							className="px-1.5 text-[12px] text-foreground/45 leading-4"
						>
							{photo.status === "uploading" ? "Uploading" : "Ready"}
						</p>
					</>
				)}
			</div>
			<button
				aria-label={`Remove ${photo.name}`}
				className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-foreground/50 outline-none transition-colors hover:bg-frame hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={() => onRemove(photo.key)}
				title="Remove"
				type="button"
			>
				<X aria-hidden="true" className="size-3.5" />
			</button>
		</li>
	);
}

/**
 * The photos of the post being written, each with its upload state, a
 * field for its description and a remove button, and the message about
 * files that were refused.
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
	if (photos.length === 0 && !problem) {
		return null;
	}
	return (
		<div className="mt-3 space-y-2">
			{photos.length > 0 && (
				<ul
					aria-label="Photos in this post"
					className="grid gap-2 sm:grid-cols-2"
				>
					{photos.map((photo) => (
						<PhotoItem
							key={photo.key}
							onAlt={onAlt}
							onRemove={onRemove}
							photo={photo}
						/>
					))}
				</ul>
			)}
			{problem && (
				<p className="text-[13px] text-rose-600 leading-snug" role="alert">
					{problem}
				</p>
			)}
		</div>
	);
}
