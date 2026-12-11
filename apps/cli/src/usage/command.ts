import type { CliCommand } from "../cli-command.ts";
import {
	ensureNoExtraPositionals,
	parseOptions,
	readBooleanOption,
	readIntegerOption,
	readStringOption,
} from "../cli-options.ts";
import { USAGE_GROUPINGS, type UsageGrouping } from "./report.ts";

/** Days `un usage` totals when --days is not given. */
export const DEFAULT_USAGE_DAYS = 30;
const MAX_USAGE_DAYS = 3650;

const isGrouping = (value: string): value is UsageGrouping =>
	USAGE_GROUPINGS.some((grouping) => grouping === value);

/** Parses `un usage [--days N] [--by day|tool|model|project] [--json] [--sync]`. */
export const usageCommand = (args: readonly string[]): CliCommand => {
	const options = parseOptions(args, {
		by: "value",
		days: "value",
		json: "boolean",
		sync: "boolean",
	});
	ensureNoExtraPositionals(options, 0);
	const by = readStringOption(options, "by") ?? null;
	if (by !== null && !isGrouping(by)) {
		throw new Error(`--by must be one of: ${USAGE_GROUPINGS.join(", ")}.`);
	}
	const sync = readBooleanOption(options, "sync");
	if (
		sync &&
		(options.values.has("by") ||
			options.values.has("days") ||
			options.values.has("json"))
	) {
		throw new Error(
			"--sync always sends the saved days and cannot be combined with --by, --days or --json.",
		);
	}
	return {
		by,
		command: "usage",
		days: readIntegerOption(
			options,
			"days",
			DEFAULT_USAGE_DAYS,
			1,
			MAX_USAGE_DAYS,
		),
		json: readBooleanOption(options, "json"),
		sync,
	};
};
