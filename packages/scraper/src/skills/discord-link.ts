import { z } from "zod";
import {
	type DiscordApiMessage,
	type DiscordFetchDeps,
	discordGet,
	discordMessageToSource,
} from "../bulk/discord-source.ts";
import { sleep } from "../sleep.ts";
import {
	type CandidateUrls,
	messageCandidates,
	type UrlCheck,
} from "./candidates.ts";
import { linkField, parseSkillInput, SkillInputError } from "./input.ts";

/** https://discord.com/channels/<server>/<channel>/<message> */
const MESSAGE_LINK_RE =
	/^https:\/\/(?:(?:www|ptb|canary)\.)?discord(?:app)?\.com\/channels\/\d+\/(\d+)\/(\d+)\/?(?:[?#].*)?$/;
const NEEDED_LINK =
	"a link to a message in a Discord server, such as https://discord.com/channels/1/2/3";

const discordLinkInput = z.object({ url: linkField(NEEDED_LINK) });

export type DiscordLinkInput = z.infer<typeof discordLinkInput>;

export interface DiscordLinkDeps {
	checkUrl?: UrlCheck;
	discord?: DiscordFetchDeps;
}

async function loadDiscord(): Promise<DiscordFetchDeps> {
	const { env } = await import("@updatenight/env/server");
	const token = env.DISCORD_BOT_TOKEN;
	if (!token) {
		throw new Error("DISCORD_BOT_TOKEN not set");
	}
	return { fetch: (url, init) => fetch(url, init), sleep, token };
}

/** The discord-link skill: one message link in, the links it shares out. */
export async function runDiscordLinkSkill(
	input: DiscordLinkInput,
	deps: DiscordLinkDeps = {}
): Promise<CandidateUrls> {
	const { url } = parseSkillInput(discordLinkInput, input);
	const [, channelId, messageId] = MESSAGE_LINK_RE.exec(url) ?? [];
	if (!(channelId && messageId)) {
		throw new SkillInputError(`url must be ${NEEDED_LINK}.`);
	}
	const message = await discordGet<DiscordApiMessage>(
		`/channels/${channelId}/messages/${messageId}`,
		deps.discord ?? (await loadDiscord())
	);
	return messageCandidates(
		[discordMessageToSource(message, channelId, channelId)],
		deps.checkUrl
	);
}
