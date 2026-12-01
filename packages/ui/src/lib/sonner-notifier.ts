import { toast } from "sonner";
import type { Notifier } from "./notifier";

/** Notifier backed by sonner (apps/web). */
export const sonnerNotifier: Notifier = {
	error: (title, description) => toast.error(title, { description }),
	success: (title, description) => toast.success(title, { description }),
};
