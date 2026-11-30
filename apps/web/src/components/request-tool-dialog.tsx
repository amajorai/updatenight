"use client";

import { RequestToolDialog as SharedRequestToolDialog } from "@updatenight/ui/components/request-tool-dialog";
import { sonnerNotifier } from "@updatenight/ui/lib/sonner-notifier";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";
import {
	fetchOgPreview,
	submitToolRequest,
} from "@/src/lib/request-tool-actions";

/** Web binding of the shared dialog: API calls, sonner toasts, offline guard. */
export function RequestToolDialog({
	triggerClassName,
	triggerLabel,
}: {
	triggerClassName?: string;
	triggerLabel?: string;
} = {}) {
	const online = useOnline();
	return (
		<SharedRequestToolDialog
			canSubmit={requireConnection}
			fetchPreview={fetchOgPreview}
			footerNotice={<ConnectionNotice what="Requesting a tool" />}
			formatSubmitError={connectionMessage}
			notify={sonnerNotifier}
			online={online}
			submitRequest={submitToolRequest}
			triggerClassName={triggerClassName}
			triggerLabel={triggerLabel}
		/>
	);
}
