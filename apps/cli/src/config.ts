import { homedir } from "node:os";
import { isAbsolute, join, win32 } from "node:path";
import { z } from "zod";
import {
	protectCredentialFile,
	readCredentialFile,
	UnsafeCredentialPathError,
	writeCredentialFile,
} from "./credential-file.ts";

const configSchema = z.object({
	token: z.string().trim().min(1).nullable().optional(),
});

export interface Config {
	readonly token: string | null;
}

const DEFAULT_CONFIG: Config = { token: null };

export const parseConfig = (content: string): Config => {
	try {
		const result = configSchema.safeParse(JSON.parse(content));
		return result.success
			? { token: result.data.token ?? null }
			: DEFAULT_CONFIG;
	} catch {
		return DEFAULT_CONFIG;
	}
};

export const getConfigPath = (
	env: Readonly<Record<string, string | undefined>> = process.env,
	platform: NodeJS.Platform = process.platform,
	homeDirectory: string = homedir(),
): string => {
	if (platform === "win32") {
		const appData =
			env.APPDATA && win32.isAbsolute(env.APPDATA)
				? env.APPDATA
				: join(homeDirectory, "AppData", "Roaming");
		return join(appData, "updatenight", "config.json");
	}

	const xdgConfigHome = env.XDG_CONFIG_HOME;
	const configDirectory =
		xdgConfigHome && isAbsolute(xdgConfigHome)
			? xdgConfigHome
			: join(homeDirectory, ".config");
	return join(configDirectory, "updatenight", "config.json");
};

export const createConfigStore = (filePath: string) => {
	// A relative path would resolve against whatever directory un runs in, so
	// credentials are only ever read from or written to an absolute location.
	const hasUsablePath = isAbsolute(filePath);

	const load = async (): Promise<Config> => {
		if (!hasUsablePath) {
			return DEFAULT_CONFIG;
		}
		try {
			const content = await readCredentialFile(filePath);
			if (content === null) {
				return DEFAULT_CONFIG;
			}
			const config = parseConfig(content);
			if (config.token) {
				// Repairs a token file left readable by an older CLI release.
				await protectCredentialFile(filePath);
			}
			return config;
		} catch (error) {
			if (error instanceof UnsafeCredentialPathError) {
				throw error;
			}
			throw new Error("Could not read the Update Night CLI config.", {
				cause: error,
			});
		}
	};

	const save = async (config: Config): Promise<void> => {
		const parsedConfig = configSchema.parse(config);
		if (!hasUsablePath) {
			throw new Error(
				"The Update Night CLI config directory is unavailable. Set HOME or APPDATA to an absolute path.",
			);
		}
		await writeCredentialFile(
			filePath,
			JSON.stringify({ token: parsedConfig.token ?? null }, null, 2),
		);
	};

	const logout = async (): Promise<void> => save({ token: null });

	return { load, logout, save };
};

export const configStore = createConfigStore(getConfigPath());
