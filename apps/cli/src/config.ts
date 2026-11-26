import { chmod, mkdir, open, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { z } from "zod";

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
		const appData = env.APPDATA ?? join(homeDirectory, "AppData", "Roaming");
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
	const load = async (): Promise<Config> => {
		try {
			return parseConfig(await readFile(filePath, "utf8"));
		} catch (error) {
			if (
				error instanceof Error &&
				"code" in error &&
				error.code === "ENOENT"
			) {
				return DEFAULT_CONFIG;
			}
			throw new Error("Could not read the Update Night CLI config.", {
				cause: error,
			});
		}
	};

	const save = async (config: Config): Promise<void> => {
		const parsedConfig = configSchema.parse(config);
		await mkdir(dirname(filePath), { recursive: true, mode: 0o700 });
		const file = await open(filePath, "w", 0o600);
		try {
			if (process.platform !== "win32") {
				await chmod(filePath, 0o600);
			}
			await file.writeFile(
				JSON.stringify({ token: parsedConfig.token ?? null }, null, 2),
				"utf8",
			);
			await file.sync();
		} finally {
			await file.close();
		}
	};

	const logout = async (): Promise<void> => save({ token: null });

	return { load, logout, save };
};

export const configStore = createConfigStore(getConfigPath());
