import { Button } from "@updatenight/ui/components/button";
import {
	type RequestToolNotifier,
	RequestToolDialog as SharedRequestToolDialog,
} from "@updatenight/ui/components/request-tool-dialog";
import { sileo } from "sileo";
import { fetchOgPreview, submitToolRequest } from "@/lib/request-tool-actions";

const notify: RequestToolNotifier = {
	error: (title) => sileo.error({ title }),
	success: (title, description) => sileo.success({ title, description }),
};

/** TanStack binding of the shared dialog: server functions and sileo toasts. */
export function RequestToolDialog() {
	return (
		<SharedRequestToolDialog
			fetchPreview={(url) => fetchOgPreview({ data: { url } })}
			notify={notify}
			submitRequest={(data) => submitToolRequest({ data })}
			triggerLabel="Request"
			triggerRender={
				<Button
					className="h-auto rounded-full px-3 py-1 font-medium text-foreground/30 text-sm hover:bg-foreground/5 hover:text-foreground/70"
					variant="ghost"
				/>
			}
		/>
	);
}
