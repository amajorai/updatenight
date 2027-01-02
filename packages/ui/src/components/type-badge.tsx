import type { BadgeTone } from "@updatenight/ui/lib/badge-classes";
import {
	AppWindow,
	Archive,
	Banknote,
	Blocks,
	CircleArrowUp,
	CodeXml,
	GitFork,
	Globe,
	GraduationCap,
	Handshake,
	ListTodo,
	type LucideIcon,
	Mail,
	MessageCircle,
	Microscope,
	Newspaper,
	Package,
	Plug,
	Reply,
	Rocket,
	SquarePen,
	Trophy,
	Users,
	Wrench,
} from "lucide-react";
import { Badge, type BadgeProps } from "./badge";

interface TypeLook {
	icon: LucideIcon;
	label: string;
	tone: BadgeTone;
}

/**
 * What a thing is: its icon, its colour and its word. A type looks the same
 * everywhere, so add a new one here and not on the page that shows it.
 */
export const TYPE_BADGES = {
	// What is in the feed and in the directory.
	news: { icon: Newspaper, label: "News", tone: "blue" },
	tool: { icon: Wrench, label: "Tool", tone: "orange" },
	skill: { icon: GraduationCap, label: "Skill", tone: "violet" },
	mcp: { icon: Plug, label: "MCP server", tone: "green" },
	component: { icon: Blocks, label: "Component", tone: "cyan" },
	"component-library": { icon: Blocks, label: "Components", tone: "cyan" },
	newsletter: { icon: Mail, label: "Newsletter", tone: "pink" },
	// Categories of news.
	launch: { icon: Rocket, label: "Launch", tone: "pink" },
	update: { icon: CircleArrowUp, label: "Update", tone: "green" },
	research: { icon: Microscope, label: "Research", tone: "violet" },
	funding: { icon: Banknote, label: "Funding", tone: "lime" },
	acquisition: { icon: Handshake, label: "Acquisition", tone: "orange" },
	community: { icon: Users, label: "Community", tone: "cyan" },
	deprecation: { icon: Archive, label: "Deprecation", tone: "red" },
	// Projects. A project that is a tool is a "tool" above.
	app: { icon: AppWindow, label: "App", tone: "indigo" },
	website: { icon: Globe, label: "Website", tone: "blue" },
	"open-source": { icon: GitFork, label: "Open source", tone: "lime" },
	// What people write, in reports.
	post: { icon: SquarePen, label: "Post", tone: "indigo" },
	reply: { icon: Reply, label: "Reply", tone: "violet" },
	message: { icon: MessageCircle, label: "Message", tone: "cyan" },
	todo: { icon: ListTodo, label: "Todo", tone: "pink" },
	entry: { icon: Package, label: "Entry", tone: "orange" },
	// Events.
	challenge: { icon: Trophy, label: "Challenge", tone: "amber" },
	hackathon: { icon: CodeXml, label: "Hackathon", tone: "violet" },
	meetup: { icon: Users, label: "Meetup", tone: "cyan" },
} as const satisfies Record<string, TypeLook>;

export type BadgeType = keyof typeof TYPE_BADGES;

/** The categories of news that have a badge. "Other" says nothing, so no. */
export const NEWS_TYPES = [
	"launch",
	"update",
	"research",
	"funding",
	"acquisition",
	"community",
	"deprecation",
] as const satisfies readonly BadgeType[];

export type NewsType = (typeof NEWS_TYPES)[number];

/** The type of a thing: its tile and its word. `children` replaces the word. */
export function TypeBadge({
	children,
	type,
	...props
}: Omit<BadgeProps, "icon" | "mark" | "tone" | "variant"> & {
	type: BadgeType;
}) {
	const { icon, label, tone } = TYPE_BADGES[type];
	return (
		<Badge data-type={type} icon={icon} tone={tone} {...props}>
			{children ?? label}
		</Badge>
	);
}
