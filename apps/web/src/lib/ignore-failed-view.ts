// Counting a view is a call from the browser to the site, and it can fail on
// the way (a dropped connection, a page left early, an automated browser). The
// visitor loses nothing, so it must never show up as a page error.
export async function ignoreFailedView(call: Promise<void>): Promise<void> {
	try {
		await call;
	} catch {
		// non-fatal, this one view is not counted
	}
}
