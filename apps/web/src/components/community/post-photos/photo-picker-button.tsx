"use client";

import { ImagePlus } from "lucide-react";
import { useRef } from "react";
import { toolButtonClass } from "../composer-tool";
import { PHOTO_ACCEPT } from "./photo-rules";

/** The toolbar button that opens the file picker for photos. */
export function PhotoPickerButton({
	onPick,
}: {
	onPick: (files: File[]) => void;
}) {
	const input = useRef<HTMLInputElement | null>(null);
	return (
		<>
			<button
				aria-label="Add photos"
				className={toolButtonClass()}
				onClick={() => input.current?.click()}
				// Keep the cursor in the text, so the toolbar stays open.
				onMouseDown={(event) => event.preventDefault()}
				title="Add photos"
				type="button"
			>
				<ImagePlus aria-hidden="true" className="size-4" />
			</button>
			<input
				accept={PHOTO_ACCEPT}
				aria-hidden="true"
				className="hidden"
				multiple
				onChange={(event) => {
					onPick(Array.from(event.target.files ?? []));
					// Picking the same file again after removing it must still count.
					event.target.value = "";
				}}
				ref={input}
				tabIndex={-1}
				type="file"
			/>
		</>
	);
}
