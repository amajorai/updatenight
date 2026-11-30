/**
 * Discord ingest: the full history of every channel in DISCORD_CHANNELS,
 * stored as RawSources by stage 1 of the bulk pipeline. Returns how many
 * rows are new.
 */
export async function ingestAllDiscordChannels(): Promise<number> {
	const { loadPipelineDeps } = await import("../bulk/deps.ts");
	const { ingestMessages, loadDiscordMessages } = await import(
		"../bulk/ingest.ts"
	);
	const deps = await loadPipelineDeps();
	await deps.connect();
	const messages = await loadDiscordMessages(deps.log);
	const result = await ingestMessages(deps, messages);
	return result.inserted;
}

/** The full history of one channel; returns how many rows are new. */
export async function ingestDiscordChannel(channelId: string): Promise<number> {
	const { loadPipelineDeps } = await import("../bulk/deps.ts");
	const { ingestMessages, loadDiscordMessages } = await import(
		"../bulk/ingest.ts"
	);
	const deps = await loadPipelineDeps();
	await deps.connect();
	const messages = await loadDiscordMessages(deps.log, [channelId]);
	const result = await ingestMessages(deps, messages);
	return result.inserted;
}
