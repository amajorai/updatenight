// Small things kept until the browser closes, in the browser's own session
// storage: never on disk, never sent. They outlive the popup and the
// background, which the browser stops when it has been idle for a while.

export async function readSession(key: string): Promise<unknown> {
	const kept = await browser.storage.session.get(key);
	return kept[key];
}

export async function writeSession(key: string, value: unknown): Promise<void> {
	await browser.storage.session.set({ [key]: value });
}

export async function dropSession(key: string): Promise<void> {
	await browser.storage.session.remove(key);
}
