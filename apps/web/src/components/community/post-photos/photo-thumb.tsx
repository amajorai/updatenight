"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { X } from "lucide-react";
import type { PendingPhoto } from "./photo-rules";

/** How much of the thumbnail is still veiled: all of it at 0, none when up. */
function veilOf(photo: PendingPhoto): number {
	if (photo.status === "uploading") {
		return 1 - photo.progress;
	}
	return photo.status === "failed" ? 1 : 0;
}

/**
 * One photo of the post being written. While it uploads it is dimmed, and the
 * dim lifts from the bottom up as the file goes, so it fills in. A click opens
 * its description and place; the small round button removes it.
 */
export function PhotoThumb({
	editing,
	editorId,
	onEdit,
	onRemove,
	photo,
	position,
}: {
	/** Its description is open below the row. */
	editing: boolean;
	editorId: string;
	onEdit: () => void;
	onRemove: () => void;
	photo: PendingPhoto;
	/** 1 for the first photo, for the labels. */
	position: number;
}) {
	const veil = veilOf(photo);
	const described = photo.alt.trim().length > 0;
	return (
		// Four fit side by side on a narrow phone too: they share the row.
		<li className="relative aspect-square min-w-0 max-w-16 flex-1">
			<button
				aria-controls={editing ? editorId : undefined}
				aria-expanded={editing}
				aria-label={`Photo ${position}: ${described ? "edit" : "add"} its description`}
				className={cn(
					"relative block size-full overflow-hidden rounded-xl bg-frame outline-none focus-visible:ring-2 focus-visible:ring-ring",
					editing && "ring-2 ring-foreground/40",
					photo.status === "failed" && "ring-2 ring-destructive"
				)}
				onClick={onEdit}
				// Keep the cursor in the text, so the toolbar stays open.
				onMouseDown={(event) => event.preventDefault()}
				title={photo.name}
				type="button"
			>
				{/* biome-ignore lint/performance/noImgElement: a local preview of the picked file, before it has a public address */}
				<img
					alt=""
					className="size-full object-cover"
					height={64}
					src={photo.preview}
					width={64}
				/>
				<span
					aria-hidden="true"
					className="absolute inset-x-0 top-0 bg-frame/70 transition-[height] duration-150 ease-out motion-reduce:transition-none"
					style={{ height: `${Math.round(veil * 100)}%` }}
				/>
				{described && (
					<span
						aria-hidden="true"
						className="absolute bottom-1 left-1 rounded bg-foreground/75 px-1 font-semibold text-[9px] text-background leading-3.5"
					>
						ALT
					</span>
				)}
			</button>
			<button
				aria-label={`Remove photo ${position}`}
				className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
				onClick={onRemove}
				onMouseDown={(event) => event.preventDefault()}
				title="Remove"
				type="button"
			>
				<X aria-hidden="true" className="size-3" strokeWidth={2.5} />
			</button>
		</li>
	);
}
