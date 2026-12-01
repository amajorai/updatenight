import { sileo } from "sileo";
import type { Notifier } from "./notifier";

/** Notifier backed by sileo (apps/web-tanstack). */
export const sileoNotifier: Notifier = {
	error: (title, description) => sileo.error({ title, description }),
	success: (title, description) => sileo.success({ title, description }),
};
