#!/usr/bin/env bun
import { createCliRenderer } from "@opentui/core";
import { createRoot } from "@opentui/react";
import { createApiClient } from "./api.ts";
import { deviceLogin } from "./auth.ts";
import {
	addCatalogEntry,
	getCatalogStatus,
	publishCatalog,
	removeCatalogEntry,
	validateCatalogManifest,
} from "./catalog-store-cli.ts";
import { parseCliArgs } from "./cli.ts";
import { CLI_HELP } from "./cli-help.ts";
import { configStore } from "./config.ts";
import { installEntryFiles } from "./install-files.ts";
import {
	formatEntryOutput,
	formatNewsOutput,
	formatSearchOutput,
} from "./output.ts";
import { terminalBlock, terminalJson } from "./security.ts";
import {
	defaultProgressDeps,
	runProgress,
	runProgressReview,
} from "./progress/run.ts";
import { version as VERSION } from "../package.json";
import { CatalogApp } from "./tui.tsx";
import { runUsage } from "./usage/run.ts";

// Every line printed by a command passes through here, so text that came from
// the API or from files on disk cannot send control sequences to the terminal.
const writeLine = (message: string): void => {
	process.stdout.write(`${terminalBlock(message)}\n`);
};

const runTui = async (): Promise<void> => {
	if (!process.stdin.isTTY || !process.stdout.isTTY) {
		throw new Error("No terminal detected. Run un directly in your shell.");
	}
	const config = await configStore.load();
	const renderer = await createCliRenderer({ exitOnCtrlC: false });
	createRoot(renderer).render(
		<CatalogApp api={createApiClient()} token={config.token} />,
	);
};

const run = async (): Promise<void> => {
	const command = parseCliArgs(process.argv.slice(2));
	switch (command.command) {
		case "help":
			writeLine(CLI_HELP);
			return;
		case "version":
			writeLine(VERSION);
			return;
		case "tui":
			await runTui();
			return;
		case "login":
			await deviceLogin();
			return;
		case "logout":
			await configStore.logout();
			writeLine("Logged out.");
			return;
		case "search": {
			const [api, config] = await Promise.all([
				Promise.resolve(createApiClient()),
				configStore.load(),
			]);
			const result = await api.listEntries({
				filters: command.filters,
				limit: command.limit,
				pagination: command.pagination,
				token: config.token,
			});
			writeLine(formatSearchOutput(command.query, result, command.json));
			return;
		}
		case "entry": {
			const [api, config] = await Promise.all([
				Promise.resolve(createApiClient()),
				configStore.load(),
			]);
			const entry = await api.getEntry({
				kind: command.kind,
				slug: command.slug,
				token: config.token,
			});
			writeLine(formatEntryOutput(entry, command.json));
			return;
		}
		case "news": {
			const [api, config] = await Promise.all([
				Promise.resolve(createApiClient()),
				configStore.load(),
			]);
			const result = await api.getNews({
				days: command.days,
				limit: command.limit,
				page: command.page,
				token: config.token,
			});
			writeLine(formatNewsOutput(result, command.json));
			return;
		}
		case "usage":
			await runUsage(command, writeLine);
			return;
		case "progress":
			await runProgress(command, await defaultProgressDeps(writeLine));
			return;
		case "progress-review":
			await runProgressReview(await defaultProgressDeps(writeLine));
			return;
		case "item-files": {
			const api = createApiClient();
			const bundle = await api.getEntryFiles({
				kind: command.kind,
				slug: command.slug,
			});
			writeLine(
				command.json
					? terminalJson(bundle)
					: [
							...bundle.files.map(
								(file) =>
									`${file.path} (${new TextEncoder().encode(file.content).byteLength} bytes)`,
							),
							...(bundle.integrationPlan
								? ["", "Integration plan:", bundle.integrationPlan]
								: []),
						].join("\n"),
			);
			return;
		}
		case "add": {
			const result = await installEntryFiles({
				api: createApiClient(),
				directory: command.directory,
				entry: { kind: command.kind, slug: command.slug },
				dryRun: command.dryRun,
				force: command.force,
			});
			writeLine(
				command.json
					? terminalJson(result)
					: [
							`${command.dryRun ? "Would write" : "Wrote"} ${result.files.filter((file) => file.status === "written").length} file(s) under ${result.directory}.`,
							...result.files.map((file) => `  ${file.status}: ${file.path}`),
							...(result.integrationPlan
								? ["", "Integration plan:", result.integrationPlan]
								: []),
						].join("\n"),
			);
			return;
		}
		case "catalog-init": {
			const manifest = await addCatalogEntry(
				process.cwd(),
				command.manifestPath,
				command.entry,
			);
			writeLine(
				`Added ${command.entry.kind}/${command.entry.slug}. Manifest now has ${manifest.entries.length} entries.`,
			);
			return;
		}
		case "catalog-validate": {
			const manifest = await validateCatalogManifest(
				process.cwd(),
				command.manifestPath,
			);
			writeLine(
				command.json
					? terminalJson({ valid: true, entryCount: manifest.entries.length })
					: `Catalog manifest is valid (${manifest.entries.length} entries).`,
			);
			return;
		}
		case "catalog-list": {
			const manifest = await validateCatalogManifest(
				process.cwd(),
				command.manifestPath,
			);
			writeLine(
				command.json
					? terminalJson(manifest)
					: manifest.entries
							.map((entry) => `${entry.kind}/${entry.slug}  ${entry.name}`)
							.join("\n"),
			);
			return;
		}
		case "catalog-status": {
			const status = await getCatalogStatus(
				process.cwd(),
				command.manifestPath,
			);
			writeLine(
				command.json
					? terminalJson(status)
					: [
							`${status.entryCount} catalog entries`,
							...Object.entries(status.counts).map(
								([kind, count]) => `  ${kind}: ${count}`,
							),
							"",
							...(status.gitChanges.length > 0
								? ["Manifest changes:", ...status.gitChanges]
								: ["Manifest has no Git changes."]),
						].join("\n"),
			);
			return;
		}
		case "catalog-remove": {
			const manifest = await removeCatalogEntry(
				process.cwd(),
				command.manifestPath,
				command.kind,
				command.slug,
			);
			writeLine(
				`Removed ${command.kind}/${command.slug}. Manifest now has ${manifest.entries.length} entries.`,
			);
			return;
		}
		case "catalog-publish": {
			const result = await publishCatalog({
				cwd: process.cwd(),
				draft: command.draft,
				dryRun: command.dryRun,
				manifestPath: command.manifestPath,
				title: command.title,
			});
			writeLine(
				result.pullRequestUrl
					? `Opened ${result.pullRequestUrl}`
					: [
							`Publish plan for ${result.branch}:`,
							...result.commands.map((step) => `  ${step}`),
						].join("\n"),
			);
			return;
		}
		default: {
			const exhaustive: never = command;
			throw new Error(`Unhandled command: ${JSON.stringify(exhaustive)}`);
		}
	}
};

// A reader such as `un usage --json | head` may close the pipe early. That
// ends the output; it is not a failure.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
	if (error.code === "EPIPE") {
		process.exit(0);
	}
	throw error;
});

run().catch((error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);
	process.stderr.write(`un: ${terminalBlock(message)}\n`);
	process.exitCode = 1;
});
