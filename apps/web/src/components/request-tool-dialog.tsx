"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import { CredenzaFooter } from "@updatenight/ui/components/credenza";
import {
	type RequestToolGate,
	RequestToolDialog as SharedRequestToolDialog,
} from "@updatenight/ui/components/request-tool-dialog";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactElement } from "react";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { refreshRequestCount } from "@/src/components/requests/use-request-count";
import { authClient } from "@/src/lib/auth-client";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";
import {
	fetchOgPreview,
	submitToolRequest,
} from "@/src/lib/request-tool-actions";

/** Only signed-in people can send a request; others get a sign-in link. */
const SignInGate: RequestToolGate = ({ children, close }) => {
	const { data: session, isPending } = authClient.useSession();
	const pathname = usePathname();
	if (isPending || session?.user) {
		return children;
	}
	return (
		<>
			<p className="text-foreground/70 text-sm">Sign in to send a request.</p>
			<CredenzaFooter>
				<Button onClick={close} type="button" variant="outline">
					Close
				</Button>
				<Link
					className={buttonVariants()}
					href={`/login?redirect=${encodeURIComponent(pathname || "/")}`}
					onClick={close}
				>
					Sign in
				</Link>
			</CredenzaFooter>
		</>
	);
};

/** Web binding of the shared dialog: API calls, sonner toasts, offline guard. */
export function RequestToolDialog({
	onSent,
	triggerClassName,
	triggerLabel,
	triggerRender,
}: {
	/** Runs after a request was sent. */
	onSent?: () => void;
	triggerClassName?: string;
	triggerLabel?: string;
	triggerRender?: ReactElement;
} = {}) {
	const online = useOnline();
	return (
		<SharedRequestToolDialog
			canSubmit={requireConnection}
			fetchPreview={fetchOgPreview}
			footerNotice={<ConnectionNotice what="Requesting a tool" />}
			formatSubmitError={connectionMessage}
			Gate={SignInGate}
			notify={sonnerNotifier}
			online={online}
			sentMessage="You find the answer under Your requests, in your menu."
			submitRequest={async (input) => {
				const refusal = await submitToolRequest(input);
				if (!refusal) {
					// The menu gets its row with the first request.
					refreshRequestCount().catch(() => undefined);
					onSent?.();
				}
				return refusal;
			}}
			triggerClassName={triggerClassName}
			triggerLabel={triggerLabel}
			triggerRender={triggerRender}
		/>
	);
}
