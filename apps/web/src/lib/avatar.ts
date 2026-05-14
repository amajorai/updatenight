import { createAvatar } from "@dicebear/core";
import * as thumbs from "@dicebear/thumbs";

export function getDiceBearUrl(seed: string): string {
	return createAvatar(thumbs, { seed }).toDataUri();
}
