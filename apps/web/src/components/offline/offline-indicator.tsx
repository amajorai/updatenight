"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { WifiOff } from "lucide-react";
import { OFFLINE_NOTICE } from "@/src/lib/offline/online";
import { useOnline } from "@/src/lib/offline/use-online";

const noticeClass =
	"border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200";

/**
 * The quiet "offline" pill of the header. It sits in the header row, which
 * has room for it, so nothing on the page moves when it shows, also on
 * phones where the bottom navigation takes the lower edge.
 */
export function OfflineIndicator({ className }: { className?: string }) {
	const online = useOnline();
	if (online) {
		return null;
	}
	return (
		<output
			aria-label={OFFLINE_NOTICE}
			className={cn(
				"inline-flex min-w-0 shrink items-center gap-1.5 rounded-full px-2.5 py-1 font-medium text-xs",
				noticeClass,
				className
			)}
			data-testid="offline-indicator"
			title={OFFLINE_NOTICE}
		>
			<WifiOff aria-hidden="true" className="size-3.5 shrink-0" />
			<span className="truncate xl:hidden">You're offline</span>
			<span className="hidden truncate xl:inline">{OFFLINE_NOTICE}</span>
		</output>
	);
}

/**
 * An inline note for a form or panel whose action needs the network. Renders
 * nothing while there is a connection. `what` names the action, for example
 * "Sign in" or "Checkout".
 */
export function ConnectionNotice({
	className,
	what,
}: {
	className?: string;
	what: string;
}) {
	const online = useOnline();
	if (online) {
		return null;
	}
	return (
		<p
			className={cn(
				"flex items-center gap-2 rounded-lg px-3 py-2 text-xs",
				noticeClass,
				className
			)}
			data-testid="needs-connection"
			role="status"
		>
			<WifiOff aria-hidden="true" className="size-3.5 shrink-0" />
			<span>{what} needs a connection. You're offline.</span>
		</p>
	);
}
