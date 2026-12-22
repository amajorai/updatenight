import { useSyncExternalStore } from "react";
import { passkeysSupported } from "@/src/lib/two-step/passkey-browser";

/** A browser does not gain or lose passkeys while a page is open. */
const subscribe = () => () => undefined;

/** Whether this browser has passkeys; true until the browser is known. */
export function usePasskeysSupported(): boolean {
	return useSyncExternalStore(subscribe, passkeysSupported, () => true);
}
