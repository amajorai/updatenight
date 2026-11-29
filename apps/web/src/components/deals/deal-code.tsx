"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** The discount code with a copy button. */
export function DealCode({ code }: { code: string }) {
	const [copied, setCopied] = useState(false);
	const [failed, setFailed] = useState(false);

	async function copy() {
		setFailed(false);
		try {
			await navigator.clipboard.writeText(code);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			setFailed(true);
		}
	}

	return (
		<div className="flex items-center gap-1.5">
			<span className="min-w-0 truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-foreground text-xs">
				{code}
			</span>
			<button
				aria-label={copied ? `Copied code ${code}` : `Copy code ${code}`}
				className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={copy}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-3.5" />
				) : (
					<Copy aria-hidden="true" className="size-3.5" />
				)}
			</button>
			<span aria-live="polite" className="sr-only">
				{copied ? "Code copied" : ""}
			</span>
			{failed && (
				<span className="text-muted-foreground text-xs">
					Select the code to copy it
				</span>
			)}
		</div>
	);
}
