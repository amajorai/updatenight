"use client";

import { Check, Copy } from "@updatenight/icons/lucide";
import { cn } from "@updatenight/ui/lib/utils";
import { Download } from "lucide-react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
} from "@/src/components/gallery/gallery-classes";
import { useCopy } from "@/src/components/share/copy-link";
import { saveBlob } from "@/src/lib/download-file";
import { recoveryCodesText } from "@/src/lib/two-step/setup";

const FILE_NAME = "update-night-recovery-codes.txt";

/** PANEL_ACTION on the page colour of this block. */
const ACTION = cn(PANEL_ACTION, "bg-frame hover:bg-frame/60");

/** New recovery codes, shown this once; `onSaved` puts them away. */
export function RecoveryCodes({
	codes,
	onSaved,
}: {
	codes: readonly string[];
	onSaved: () => void;
}) {
	const text = recoveryCodesText(codes);
	const { copied, copy } = useCopy(text);
	return (
		<div
			className="rounded-2xl bg-background p-4 sm:p-5"
			data-testid="recovery-codes"
			role="status"
		>
			<p className="font-medium text-[14px] text-foreground">
				Save your recovery codes
			</p>
			<p className="mt-1 text-[13px] text-muted-foreground">
				They are the way back in when you lose your phone or passkey. Each works
				once, and they are not shown again.
			</p>
			<ul className="my-4 grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-[14px] text-foreground">
				{codes.map((code) => (
					<li className="select-all" key={code}>
						{code}
					</li>
				))}
			</ul>
			<div className="flex flex-wrap gap-2">
				<button className={ACTION} onClick={copy} type="button">
					{copied ? (
						<Check aria-hidden="true" className="size-4" />
					) : (
						<Copy aria-hidden="true" className="size-4" />
					)}
					{copied ? "Copied" : "Copy"}
				</button>
				<button
					className={ACTION}
					onClick={() =>
						saveBlob(new Blob([text], { type: "text/plain" }), FILE_NAME)
					}
					type="button"
				>
					<Download aria-hidden="true" className="size-4" />
					Download
				</button>
				<button className={PANEL_ACTION_SOLID} onClick={onSaved} type="button">
					I saved them
				</button>
			</div>
		</div>
	);
}
