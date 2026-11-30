"use client";

import {
	type RequestToolNotifier,
	RequestToolDialog as SharedRequestToolDialog,
} from "@updatenight/ui/components/request-tool-dialog";
import { toast } from "sonner";
import { ConnectionNotice } from "@/src/components/offline/offline-indicator";
import { connectionMessage } from "@/src/lib/offline/online";
import { requireConnection, useOnline } from "@/src/lib/offline/use-online";
import {
	fetchOgPreview,
	submitToolRequest,
} from "@/src/lib/request-tool-actions";

const notify: RequestToolNotifier = {
	error: (title) => toast.error(title),
	success: (title, description) => toast.success(title, { description }),
};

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
			notify={notify}
			online={online}
			submitRequest={submitToolRequest}
			triggerClassName={triggerClassName}
			triggerLabel={triggerLabel}
		/>
	);
}
