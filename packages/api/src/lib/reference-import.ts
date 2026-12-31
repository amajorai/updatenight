import { serverStop } from "@updatenight/config/server-stop";

/**
 * Starts the scheduler of the reference import inside the API server (see
 * packages/scraper/src/references/scheduler.ts): links in public posts and
 * projects that are not in the directory yet are added to it. Nothing is
 * loaded unless REFERENCE_IMPORT_ENABLED is set, so a server without it
 * starts as before.
 */
export async function startReferenceImportInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!source.REFERENCE_IMPORT_ENABLED?.trim()) {
		return;
	}
	const { runReferenceImportIfDue, startReferenceImportScheduler } =
		await import("@updatenight/scraper");
	startReferenceImportScheduler(source, {
		runIfDue: runReferenceImportIfDue,
		log: (line) => console.log(`[reference-import] ${line}`),
		setTimer: serverStop.setTimer,
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
