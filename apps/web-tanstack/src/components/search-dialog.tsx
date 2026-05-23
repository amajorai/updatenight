import { Dialog } from "@base-ui/react/dialog";
import { useNavigate } from "@tanstack/react-router";
import { Input } from "@updatenight/ui/components/input";
import { useEffect, useRef, useState } from "react";

interface SearchDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
	const navigate = useNavigate();
	const [value, setValue] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!open) setValue("");
	}, [open]);

	useEffect(() => {
		if (open) {
			requestAnimationFrame(() => inputRef.current?.focus());
		}
	}, [open]);

	function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
		if (e.key === "Enter" && value.trim()) {
			navigate({ to: "/search", search: { q: value.trim(), kind: undefined } });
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
				<Dialog.Popup className="data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 fixed top-[28%] left-1/2 z-50 w-full max-w-2xl -translate-x-1/2 px-4 outline-none duration-150">
					<div className="rounded-2xl bg-background/95 p-2 shadow-2xl ring-1 ring-border/50 backdrop-blur-xl">
						<Input
							className="w-full bg-background"
							inputSize="xl"
							onChange={(e) => setValue(e.target.value)}
							onKeyDown={handleKeyDown}
							placeholder="Search tools, skills, MCP servers..."
							ref={inputRef}
							type="search"
							value={value}
						/>
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
