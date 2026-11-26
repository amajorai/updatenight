"use client";

import { Input } from "@updatenight/ui/components/input";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface SearchDialogProps {
	onOpenChange: (open: boolean) => void;
	open: boolean;
}

export function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
	const router = useRouter();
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
			router.push(`/search?q=${encodeURIComponent(value.trim())}`);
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
				</div>
			</div>
		</div>
	);
}
