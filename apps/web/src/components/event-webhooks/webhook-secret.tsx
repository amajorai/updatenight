"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import {
	PANEL_ACTION,
	PANEL_ACTION_SOLID,
} from "@/src/components/gallery/gallery-classes";
import { useCopy } from "@/src/components/share/copy-link";

/** PANEL_ACTION on the page colour of this block. */
const ACTION = cn(PANEL_ACTION, "bg-frame hover:bg-frame/60");

/** The signing secret of a new webhook, shown this once; `onSaved` puts it away. */
export function WebhookSecret({
	onSaved,
	secret,
}: {
	onSaved: () => void;
	secret: string;
}) {
	const { copied, copy } = useCopy(secret);
	return (
		<div className="mb-5 rounded-2xl bg-background p-4 sm:p-5" role="status">
			<p className="font-medium text-[14px] text-foreground">
				Save your signing secret
			</p>
			<p className="mt-1 text-[13px] text-muted-foreground">
				Your server uses it to check that a request came from Update Night. It
				is not shown again.
			</p>
			<code className="my-4 block select-all break-all font-mono text-[13.5px] text-foreground">
				{secret}
			</code>
			<div className="flex flex-wrap gap-2">
				<button className={ACTION} onClick={copy} type="button">
					{copied ? (
						<Check aria-hidden="true" className="size-4" />
					) : (
						<Copy aria-hidden="true" className="size-4" />
					)}
					{copied ? "Copied" : "Copy"}
				</button>
				<button className={PANEL_ACTION_SOLID} onClick={onSaved} type="button">
					I saved it
				</button>
			</div>
		</div>
	);
}
