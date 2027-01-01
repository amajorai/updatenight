import { serverStop } from "@updatenight/config/server-stop";
import { checkWaitingPhotos } from "./hidden-photos.ts";

const LOOK_MS = 10 * 60 * 1000;

let running = false;

/** Moves the photos that wait, unless this server is at it already. */
async function look(): Promise<void> {
	if (running || serverStop.stopping()) {
		return;
	}
	running = true;
	try {
		const { failed, settled } = await checkWaitingPhotos();
		if (failed > 0) {
			console.error(`[post-photos] ${failed} failed, ${settled} done`);
		}
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		console.error(`[post-photos] look failed: ${name}`);
	} finally {
		running = false;
	}
}

/**
 * Starts the looks inside the API server: photos whose move failed, or was
 * cut by a restart, and photos that only an article still shows. A look can
 * be done again at any point, so a stop of the server does not wait for it.
 */
export function startPhotoChecksInServer(): void {
	const timer = setInterval(look, LOOK_MS);
	timer.unref?.();
}
