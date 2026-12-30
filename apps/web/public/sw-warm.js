/*
 * The offline worker's warm-up, asked for by the page (first visit, saved
 * entries). Loaded by sw.js.
 */
(() => {
	const {
		CACHE_NAMES,
		WARM_FRESH_MS,
		WARM_PARALLEL,
		HEADER_SAVED,
		parseUrl,
		classifyRequest,
		pageKey,
		limitWarmItems,
		config,
		OFFLINE_KEY,
		shared,
		noop,
		readCached,
		cacheAsset,
		savePage,
		saveData,
	} = self.__un;

	/** Warm-up jobs run one after the other and stop when a purge is asked for. */
	let warmQueue = Promise.resolve();

	async function warmPage(key, epoch, saved) {
		if (saved) {
			const cached = await readCached(CACHE_NAMES.pages, key, WARM_FRESH_MS);
			if (cached?.headers.get(HEADER_SAVED) === "1") {
				return false;
			}
		}
		const response = await fetch(key, {
			credentials: "include",
			headers: { accept: "text/html" },
			priority: "low",
		});
		return savePage(key, response, epoch, saved);
	}

	async function warmOne(item, epoch) {
		const url = parseUrl(item.url);
		if (!url) {
			return false;
		}
		const page = item.kind === "page" || item.kind === "saved";
		const kind = classifyRequest(
			{
				method: "GET",
				url: url.href,
				mode: page ? "navigate" : "cors",
				destination: "",
				rsc: false,
			},
			config
		);
		const key = pageKey(url);
		if (page && kind === "navigate" && key !== OFFLINE_KEY) {
			return warmPage(key, epoch, item.kind === "saved");
		}
		if (item.kind === "data" && kind === "data") {
			const response = await fetch(key, {
				credentials: "include",
				priority: "low",
			});
			return saveData(key, response, epoch);
		}
		if (item.kind === "asset" && kind === "static") {
			return cacheAsset(key);
		}
		return false;
	}

	async function warm(items) {
		const epoch = shared.userEpoch;
		const queue = limitWarmItems(items);
		let stored = 0;
		async function worker() {
			while (queue.length > 0 && epoch === shared.userEpoch) {
				const item = queue.shift();
				// At most four requests run at a time on purpose.
				const ok = await warmOne(item, epoch).catch(() => false);
				if (ok) {
					stored += 1;
				}
			}
		}
		await Promise.all(Array.from({ length: WARM_PARALLEL }, () => worker()));
		return stored;
	}

	/** A warm-up starts only after the purges and session reports asked before it. */
	function requestWarm(items) {
		const ready = shared.controlQueue;
		const run = warmQueue.then(() => ready).then(() => warm(items));
		warmQueue = run.catch(noop);
		return run;
	}

	Object.assign(self.__un, { warm, requestWarm });
})();
