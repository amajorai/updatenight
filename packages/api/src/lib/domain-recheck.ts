import { serverStop } from "@updatenight/config/server-stop";

/**
 * Reads verified domains again from inside the API server, so a Verified
 * badge goes when its proof goes. Every half hour it checks the domains that
 * are due (each verified domain once a day, an hour after a miss); two
 * misses in a row take the badge away (domain-verify.ts). On unless
 * DOMAIN_RECHECK_ENABLED is "false". Two servers doing the same tick only
 * read the same records twice.
 */

/** How often due domains are looked for. */
export const RECHECK_TICK_MS = 30 * 60 * 1000;
/** Wait after server start, so a deploy settles first. */
export const RECHECK_FIRST_TICK_MS = 10 * 60 * 1000;

export interface DomainRecheckDeps {
	clearTimer: (timer: unknown) => void;
	log: (line: string) => void;
	run: () => Promise<{ checked: number; lapsed: number }>;
	setTimer: (work: () => void, ms: number) => unknown;
}

export function domainRecheckOn(
	source: Record<string, string | undefined>
): boolean {
	const value = source.DOMAIN_RECHECK_ENABLED?.trim().toLowerCase();
	return !(value === "false" || value === "0" || value === "off");
}

export function startDomainRecheck(deps: DomainRecheckDeps) {
	let timer: unknown = null;
	let stopped = false;
	const tick = async () => {
		try {
			const stats = await deps.run();
			if (stats.checked > 0) {
				deps.log(
					`domains: ${stats.checked} checked, ${stats.lapsed} lost their badge`
				);
			}
		} catch (error) {
			deps.log(
				`domains: ${error instanceof Error ? error.message : String(error)}`
			);
		}
	};
	const schedule = (ms: number) => {
		if (stopped) {
			return;
		}
		const handle = deps.setTimer(() => {
			tick().finally(() => schedule(RECHECK_TICK_MS));
		}, ms);
		(handle as { unref?: () => void } | null)?.unref?.();
		timer = handle;
	};
	schedule(RECHECK_FIRST_TICK_MS);
	return {
		tick,
		stop: () => {
			stopped = true;
			deps.clearTimer(timer);
		},
	};
}

export async function startDomainRecheckInServer(
	source: Record<string, string | undefined> = process.env
): Promise<void> {
	if (!domainRecheckOn(source)) {
		return;
	}
	const { connectedDb } = await import("./connected-db.ts");
	const { liveDomainReaders, recheckDueDomains } = await import(
		"./domain-verify-store.ts"
	);
	startDomainRecheck({
		run: async () => {
			await connectedDb();
			return await recheckDueDomains(liveDomainReaders());
		},
		log: (line) => console.info(`[domains] ${line}`),
		setTimer: serverStop.setTimer,
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
