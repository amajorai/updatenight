"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Input } from "@updatenight/ui/components/input";
import {
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

export interface SearchDialogProps {
	onOpenChange: (open: boolean) => void;
	/** Opens the search page for the trimmed query; each app uses its own router. */
	onSearch: (query: string) => void;
	open: boolean;
	placeholder: string;
	/** Drawn under the box for the typed text, for example results the app can give without a page load. */
	renderResults?: (query: string) => ReactNode;
}

/** Quick search box over the page (header search button and keyboard shortcut). */
export function SearchDialog({
	onOpenChange,
	onSearch,
	open,
	placeholder,
	renderResults,
}: SearchDialogProps) {
	const [value, setValue] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!open) {
			setValue("");
		}
	}, [open]);

	useEffect(() => {
		if (open) {
			requestAnimationFrame(() => inputRef.current?.focus());
		}
	}, [open]);

	function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
		if (
			e.key === "Enter" &&
			value.trim() &&
			!(e.nativeEvent.isComposing || e.keyCode === 229)
		) {
			onSearch(value.trim());
			onOpenChange(false);
		}
		if (e.key === "Escape") {
			onOpenChange(false);
		}
	}

	return (
		<Dialog.Root onOpenChange={onOpenChange} open={open}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
				<Dialog.Popup className="data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[28%] left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 px-4 outline-none duration-150 data-closed:animate-out data-open:animate-in">
					<div className="rounded-2xl bg-background/95 p-2 shadow-2xl ring-1 ring-border/50 backdrop-blur-xl">
						<Input
							className="w-full bg-background"
							inputSize="xl"
							onChange={(e) => setValue(e.target.value)}
							onKeyDown={handleKeyDown}
							placeholder={placeholder}
							ref={inputRef}
							type="search"
							value={value}
						/>
						{renderResults?.(value)}
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
