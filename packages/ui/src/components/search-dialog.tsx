"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Input } from "@updatenight/ui/components/input";
import {
	PhoneDrawerContent,
	PhoneDrawerRoot,
} from "@updatenight/ui/components/phone-drawer";
import { useBackStep } from "@updatenight/ui/hooks/use-back-step";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import { SearchIcon } from "lucide-react";
import {
	type FormEvent,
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

/**
 * Escape closes the search, but not while a Japanese, Chinese or Korean word
 * is being built (229): there it cancels the word.
 */
export function closesSearch(event: {
	key: string;
	keyCode: number;
	nativeEvent: { isComposing: boolean };
}): boolean {
	return (
		event.key === "Escape" &&
		!(event.nativeEvent.isComposing || event.keyCode === 229)
	);
}

/**
 * Where an arrow key goes from place `at` in the rows under the box. The box
 * itself is -1. Null when the key moves nothing, so that it keeps its own use.
 */
export function rowAfter(
	key: string,
	at: number,
	count: number
): number | null {
	if (key === "ArrowDown" && at < count - 1) {
		return at + 1;
	}
	return key === "ArrowUp" && at >= 0 ? at - 1 : null;
}

/**
 * Quick search box over the page (header search button and keyboard
 * shortcut). On phones it is the bottom drawer, with the box at its top.
 */
export function SearchDialog({
	onOpenChange,
	onSearch,
	open,
	placeholder,
	renderResults,
}: SearchDialogProps) {
	const [value, setValue] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);
	const resultsRef = useRef<HTMLDivElement>(null);
	const phone = useIsPhone();
	// On phones, Back closes the drawer instead of leaving the page.
	useBackStep(phone, open, onOpenChange);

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

	function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
		if (closesSearch(e)) {
			// Else what is open under the search would close with it.
			e.preventDefault();
			onOpenChange(false);
			return;
		}
		if (e.nativeEvent.isComposing || e.keyCode === 229) {
			return;
		}
		const rows = [
			...(resultsRef.current?.querySelectorAll<HTMLElement>(
				"a[href], button"
			) ?? []),
		];
		const at = rows.indexOf(document.activeElement as HTMLElement);
		const to = rowAfter(e.key, at, rows.length);
		if (to !== null) {
			e.preventDefault();
			(rows[to] ?? inputRef.current)?.focus();
		}
	}

	/**
	 * A form, so the Search key of a phone keyboard sends it: Android
	 * keyboards often report Enter as a key still being composed (229), and a
	 * keydown check would miss it.
	 */
	function handleSubmit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const query = value.trim();
		if (!query) {
			return;
		}
		inputRef.current?.blur();
		onSearch(query);
		onOpenChange(false);
	}

	const box = (
		<search>
			<form
				action="/search"
				className="flex items-center gap-1"
				onSubmit={handleSubmit}
			>
				<Input
					// No outline or ring: the panel already says where you type.
					aria-label="Search"
					className="w-full border-0 bg-background shadow-none focus-visible:border-transparent focus-visible:ring-0"
					enterKeyHint="search"
					inputSize="xl"
					// The API refuses a longer text.
					maxLength={500}
					name="q"
					onChange={(e) => setValue(e.target.value)}
					placeholder={placeholder}
					ref={inputRef}
					type="search"
					value={value}
				/>
				{value.trim() && (
					<button
						aria-label="Search"
						className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						data-slot="search-submit"
						type="submit"
					>
						<SearchIcon aria-hidden="true" className="size-5" />
					</button>
				)}
			</form>
		</search>
	);

	if (phone) {
		return (
			<PhoneDrawerRoot onOpenChange={onOpenChange} open={open}>
				<PhoneDrawerContent
					aria-label="Search"
					className="gap-2 px-3"
					initialFocus={inputRef}
					onKeyDown={handleKeyDown}
				>
					<div className="sticky top-0 z-10 -mx-3 bg-popover px-3 pb-1">
						{box}
					</div>
					<div className="empty:hidden" ref={resultsRef}>
						{renderResults?.(value)}
					</div>
				</PhoneDrawerContent>
			</PhoneDrawerRoot>
		);
	}

	return (
		<Dialog.Root onOpenChange={onOpenChange} open={open}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
				{/* The slot name puts this window on the same open and close clock as every other dialog (motion.css). */}
				<Dialog.Popup
					aria-label="Search"
					className="data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[28%] left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 px-4 outline-none data-closed:animate-out data-open:animate-in"
					data-slot="dialog-content"
					onKeyDown={handleKeyDown}
				>
					<div className="rounded-2xl bg-background/95 p-2 shadow-2xl backdrop-blur-xl">
						{box}
						<div ref={resultsRef}>{renderResults?.(value)}</div>
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
