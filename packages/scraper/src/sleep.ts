/** Waits the given number of milliseconds; the default wait of every stage that can be told to pause. */
export const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, ms));
