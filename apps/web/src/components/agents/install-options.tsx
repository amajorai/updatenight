import { ArrowUpRight } from "lucide-react";
import { CopyBlock } from "@/src/components/agent-onboarding/copy-block";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { type InstallOption, lacksWindows } from "@/src/lib/agents/install";

/**
 * What every place that shows these commands says first: only about the kinds
 * of ways the agent has, so nobody looks for a button that is not there.
 */
export function installNote(options: readonly InstallOption[]): string {
	const has = (kind: InstallOption["kind"]) =>
		options.some((option) => option.kind === kind);
	return [
		options.length > 1 && "Pick one.",
		has("link") && "A button opens your editor, which asks before it installs.",
		has("command") &&
			"A command is copied, and runs only when you paste it into your terminal.",
	]
		.filter(Boolean)
		.join(" ");
}

/**
 * The ways to install an agent: a button for each editor it has a link for,
 * then every command in full with a copy button. Nothing here runs a command.
 * An agent without a way for Windows says so. The columns stay as wide as the
 * frame, so a long command wraps on a phone.
 */
export function InstallOptions({
	blockClassName,
	name,
	options,
}: {
	/** For a frame around the options: the colour of a command's own frame. */
	blockClassName?: string;
	name: string;
	options: readonly InstallOption[];
}) {
	const links = options.filter((option) => option.kind === "link");
	const commands = options.filter((option) => option.kind === "command");
	return (
		<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
			{links.length > 0 && (
				<div className="flex flex-wrap gap-2">
					{links.map((option) => (
						<a className={PRIMARY_ACTION} href={option.text} key={option.text}>
							{option.label}
							<ArrowUpRight aria-hidden="true" className="size-4" />
						</a>
					))}
				</div>
			)}
			{commands.map((option) => (
				<div
					className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2"
					key={option.text}
				>
					<h3 className="text-[13px] text-foreground/60">{option.label}</h3>
					<CopyBlock
						className={blockClassName}
						label={`Copy the ${option.label} command for ${name}`}
						text={option.text}
					/>
				</div>
			))}
			{lacksWindows(options) && (
				<p className="text-[13px] text-foreground/60 leading-5">
					There is no Windows command here. For Windows, see the agent's own
					website.
				</p>
			)}
		</div>
	);
}
