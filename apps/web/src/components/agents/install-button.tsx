"use client";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { cn } from "@updatenight/ui/lib/utils";
import { Download } from "lucide-react";
import { useState } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import type { InstallOption } from "@/src/lib/agents/install";
import { InstallOptions, installNote } from "./install-options";

/**
 * "Install" on an agent's card: opens the ways to install it, as a dialog, or
 * as a drawer from the bottom on phones.
 */
export function InstallButton({
	className,
	name,
	options,
}: {
	className?: string;
	name: string;
	options: InstallOption[];
}) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button
				aria-haspopup="dialog"
				aria-label={`Install ${name}`}
				className={cn(
					pillClass(false, "h-8 cursor-pointer px-3.5 text-[13px]"),
					className
				)}
				onClick={() => setOpen(true)}
				type="button"
			>
				<Download aria-hidden="true" className="size-3.5" />
				Install
			</button>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent className="max-h-[calc(100svh-2rem)] grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto overflow-x-hidden sm:max-w-lg">
					<CredenzaHeader>
						<CredenzaTitle className="pr-10 text-[20px] tracking-[-0.015em]">
							Install {name}
						</CredenzaTitle>
						<CredenzaDescription>{installNote(options)}</CredenzaDescription>
					</CredenzaHeader>
					<InstallOptions
						blockClassName="dark:bg-background"
						name={name}
						options={options}
					/>
				</CredenzaContent>
			</Credenza>
		</>
	);
}
