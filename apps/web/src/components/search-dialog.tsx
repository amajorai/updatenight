"use client";

import { Input } from "@updatenight/ui/components/input";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOnline } from "@/src/lib/offline/use-online";
import { OfflineSearchResults } from "./offline/offline-catalog";

interface SearchDialogProps {
	onOpenChange: (open: boolean) => void;
	open: boolean;
}

export function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
	const router = useRouter();
	const online = useOnline();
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

	function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
		if (e.key === "Enter" && value.trim()) {
			const href = `/search?q=${encodeURIComponent(value.trim())}`;
			if (online) {
				router.push(href);
			} else {
				// A full page load: the worker answers it from what is saved.
				window.location.assign(href);
			}
			onOpenChange(false);
		}
		if (e.key === "Escape") {
			onOpenChange(false);
		}
	}

	if (!open) {
		return null;
	}

	return (
		<div aria-modal="true" className="fixed inset-0 z-50" role="dialog">
			<button
				aria-label="Close search"
				className="absolute inset-0 cursor-default"
				onClick={() => onOpenChange(false)}
				type="button"
			/>
			<div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
			<div className="fixed top-[28%] left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 px-4">
				<div className="rounded-2xl bg-background/95 p-2 shadow-2xl ring-1 ring-border/50 backdrop-blur-xl">
					<Input
						className="w-full bg-background"
						inputSize="xl"
						onChange={(e) => setValue(e.target.value)}
						onKeyDown={handleKeyDown}
						placeholder="Search tools, skills, MCP servers, components..."
						ref={inputRef}
						type="search"
						value={value}
					/>
					{!online && value.trim() !== "" && (
						<OfflineSearchResults
							className="max-h-[50vh] overflow-y-auto px-2 pt-3 pb-1"
							limit={6}
							onNavigate={() => onOpenChange(false)}
							query={value}
							withNews={false}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
