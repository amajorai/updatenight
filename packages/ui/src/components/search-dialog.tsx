"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { Input } from "@updatenight/ui/components/input";
import { PhoneDrawerContent } from "@updatenight/ui/components/phone-drawer";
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

	function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
		if (closesSearch(e)) {
			onOpenChange(false);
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
					onKeyDown={handleKeyDown}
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
			<DrawerPrimitive.Root onOpenChange={onOpenChange} open={open}>
				<PhoneDrawerContent
					aria-label="Search"
					className="gap-2 px-3"
					initialFocus={inputRef}
				>
					<div className="sticky top-0 z-10 -mx-3 bg-popover px-3 pb-1">
						{box}
					</div>
					{renderResults?.(value)}
				</PhoneDrawerContent>
			</DrawerPrimitive.Root>
		);
	}

	return (
		<Dialog.Root onOpenChange={onOpenChange} open={open}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
				{/* The slot name puts this window on the same open and close clock as every other dialog (motion.css). */}
				<Dialog.Popup
					className="data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[28%] left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 px-4 outline-none data-closed:animate-out data-open:animate-in"
					data-slot="dialog-content"
				>
					<div className="rounded-2xl bg-background/95 p-2 shadow-2xl backdrop-blur-xl">
						{box}
						{renderResults?.(value)}
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
