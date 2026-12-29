/**
 * The channels step of an automatic run: stores the links of the team's own
 * Discord channels, Telegram channels and GitHub stars, for the sources
 * AUTO_SCRAPE_CHANNELS names. The AI stages of the run then take them. One
 * source that cannot be read is written on the job and does not stop the
 * run; the next run reads it again.
 */
import type { PipelineDeps } from "../bulk/deps.ts";
import {
	type IngestResult,
	ingestMessages,
	loadDiscordMessages,
	loadGithubStarMessages,
	loadTelegramMessages,
} from "../bulk/ingest.ts";
import type { SourceMessage } from "../bulk/shares.ts";
import { errorMessage } from "../error-text.ts";
import type { AutoChannel } from "./config.ts";

interface ChannelRead {
	archived?: number;
	messages: SourceMessage[];
	privateUrls?: string[];
}

export type ChannelReaders = Record<
	AutoChannel,
	(log: (line: string) => void) => Promise<ChannelRead>
>;

const CHANNEL_READERS: ChannelReaders = {
	discord: async (log) => ({ messages: await loadDiscordMessages(log) }),
	github: (log) => loadGithubStarMessages(log),
	telegram: async () => ({ messages: await loadTelegramMessages({}) }),
};

async function readChannel(
	pipeline: PipelineDeps,
	read: ChannelReaders[AutoChannel]
): Promise<IngestResult | null> {
	const { archived, messages, privateUrls } = await read(pipeline.log);
	if (messages.length === 0) {
		return null;
	}
	return ingestMessages(pipeline, messages, {
		privateUrls,
		skippedArchived: archived,
	});
}

export type ChannelsResult = Partial<Record<AutoChannel, IngestResult>>;

/** Reads the channels one after the other; each count is saved as it ends. */
export async function ingestChannelsStep(
	pipeline: PipelineDeps,
	channels: readonly AutoChannel[],
	write: (fields: Record<string, unknown>, error?: string) => Promise<void>,
	readers: ChannelReaders = CHANNEL_READERS
): Promise<ChannelsResult> {
	const result: ChannelsResult = {};
	for (const channel of channels) {
		let failure: string | undefined;
		const stored = await readChannel(pipeline, readers[channel]).catch(
			(error: unknown) => {
				failure = `${channel}: ${errorMessage(error)}`;
				pipeline.log(`auto scrape: ${failure}`);
				return null;
			}
		);
		if (stored) {
			result[channel] = stored;
		}
		await write({ [`stats.channels.${channel}`]: stored }, failure);
	}
	return result;
}
