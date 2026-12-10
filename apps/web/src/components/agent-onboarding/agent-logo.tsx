import { cn } from "@updatenight/ui/lib/utils";
import type { AgentClient } from "@/src/lib/agent-onboarding";

/**
 * Each client's own mark, from its brand kit (by way of svgl). A mark drawn in
 * one dark colour has a light twin for the dark theme.
 */
const LOGOS: Record<AgentClient, { dark?: string; light: string }> = {
	claude: { light: "/agent-logos/claude.svg" },
	"claude-code": { light: "/agent-logos/claude-code.svg" },
	codex: {
		dark: "/agent-logos/codex-dark.svg",
		light: "/agent-logos/codex-light.svg",
	},
	cursor: {
		dark: "/agent-logos/cursor-dark.svg",
		light: "/agent-logos/cursor-light.svg",
	},
	gemini: { light: "/agent-logos/gemini.svg" },
	vscode: { light: "/agent-logos/vscode.svg" },
	windsurf: {
		dark: "/agent-logos/windsurf-dark.svg",
		light: "/agent-logos/windsurf-light.svg",
	},
};

/** The clients whose marks stand for "any agent" on the buttons. */
export const LOGO_ROW: AgentClient[] = ["claude-code", "codex", "cursor"];

/** One client's mark. The name beside it already says the brand. */
export function AgentLogo({
	className,
	client,
}: {
	className?: string;
	client: AgentClient;
}) {
	const logo = LOGOS[client];
	const size = cn("size-4 shrink-0 object-contain", className);
	if (!logo.dark) {
		return (
			// biome-ignore lint/performance/noImgElement: a tiny SVG mark gains nothing from the image optimiser
			<img alt="" className={size} height={16} src={logo.light} width={16} />
		);
	}
	return (
		<>
			{/* biome-ignore lint/performance/noImgElement: a tiny SVG mark gains nothing from the image optimiser */}
			<img
				alt=""
				className={cn(size, "dark:hidden")}
				height={16}
				src={logo.light}
				width={16}
			/>
			{/* biome-ignore lint/performance/noImgElement: a tiny SVG mark gains nothing from the image optimiser */}
			<img
				alt=""
				className={cn(size, "hidden dark:block")}
				height={16}
				src={logo.dark}
				width={16}
			/>
		</>
	);
}

/**
 * The marks of a few clients side by side, each on a small round chip that
 * overlaps the one before it, as a hint of which agents it works with.
 */
export function AgentLogoRow({
	chip = "bg-background",
	className,
	clients = LOGO_ROW,
	ring = "ring-frame",
	small = false,
}: {
	/** The chip's own fill. */
	chip?: string;
	className?: string;
	clients?: AgentClient[];
	/** The colour behind the row, so each chip is cut out of it. */
	ring?: string;
	small?: boolean;
}) {
	return (
		<span aria-hidden="true" className={cn("flex shrink-0", className)}>
			{clients.map((client, i) => (
				<span
					className={cn(
						"grid place-items-center rounded-full ring-2",
						chip,
						small ? "size-5" : "size-6",
						i > 0 && (small ? "-ml-1" : "-ml-1.5"),
						ring
					)}
					key={client}
				>
					<AgentLogo
						className={small ? "size-3" : "size-3.5"}
						client={client}
					/>
				</span>
			))}
		</span>
	);
}
