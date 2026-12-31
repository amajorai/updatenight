import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { z } from "zod";
import { getConfigPath } from "../config.ts";
import { readCredentialFile, writeCredentialFile } from "../credential-file.ts";

const deviceSchema = z.object({ device: z.uuid() });

const parseDevice = (content: string): string | null => {
	try {
		return deviceSchema.parse(JSON.parse(content)).device;
	} catch {
		return null;
	}
};

/**
 * The id `un usage --sync` sends, so that the server keeps the days of each of
 * a person's computers apart. It is random and says nothing about the
 * computer. It has a file of its own next to the sign-in, because `un logout`
 * must not change it: with a new id the same days would count twice.
 */
export const loadDeviceId = async (
	filePath: string = join(dirname(getConfigPath()), "device.json"),
): Promise<string> => {
	const content = await readCredentialFile(filePath);
	const stored = content === null ? null : parseDevice(content);
	if (stored) {
		return stored;
	}
	const device = randomUUID();
	await writeCredentialFile(filePath, JSON.stringify({ device }, null, 2));
	return device;
};
