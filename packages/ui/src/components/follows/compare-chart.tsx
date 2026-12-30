import { cn } from "@updatenight/ui/lib/utils";
import { useId } from "react";

/**
 * A total over time next to the usual one, as two lines: a solid line for
 * this one, a dashed line for the usual one. The words come from the caller,
 * so a post, a profile or anything else can be drawn.
 */

export interface ComparePoint {
	/** Hours since the start. */
	hour: number;
	post: number | null;
	typical: number | null;
}

export interface CompareLabels {
	/** The solid line, as "This post". */
	self: string;
	/** The start of the time axis, as "Posted". */
	start: string;
	/** The dashed line, as "Your typical post". */
	typical: string;
	/** In place of the dashed line's name while there is none. */
	typicalHint: string;
	/** What is counted, as "views". */
	unit: string;
}

const W = 300;
const H = 120;
/** Room for the lines' own width at the edges. */
const EDGE = 2;

const number = new Intl.NumberFormat("en-US");

/** "3h", "2d 4h": an age on the time axis. */
export function ageLabel(hours: number): string {
	if (hours < 24) {
		return `${hours}h`;
	}
	const days = Math.floor(hours / 24);
	const rest = hours % 24;
	return rest ? `${days}d ${rest}h` : `${days}d`;
}

/** A round top for the value axis: 1, 2, 5, 10, 20, 50 and so on. */
export function roundTop(value: number): number {
	if (value <= 1) {
		return 1;
	}
	const step = 10 ** Math.floor(Math.log10(value));
	return ([1, 2, 5].find((times) => value <= times * step) ?? 10) * step;
}

/** The line through the values, open where there is none. */
function linePath(
	points: ComparePoint[],
	pick: (point: ComparePoint) => number | null,
	x: (hour: number) => number,
	y: (value: number) => number
): string {
	let path = "";
	let open = false;
	for (const point of points) {
		const value = pick(point);
		if (value !== null) {
			path += `${open ? "L" : "M"}${x(point.hour).toFixed(1)},${y(value).toFixed(1)}`;
		}
		open = value !== null;
	}
	return path;
}

/** The chart in words, for those who do not see it. */
function summaryOf(points: ComparePoint[], labels: CompareLabels): string {
	const last = points.at(-1);
	const typical = last?.typical ?? null;
	const now = `${number.format(last?.post ?? 0)} ${labels.unit} after ${ageLabel(last?.hour ?? 0)}`;
	return typical === null
		? now
		: `${now}. ${labels.typical}: ${number.format(Math.round(typical))}`;
}

export function CompareChart({
	className,
	labels,
	points,
}: {
	className?: string;
	labels: CompareLabels;
	points: ComparePoint[];
}) {
	const titleId = useId();
	const last = Math.max(1, points.at(-1)?.hour ?? 1);
	const top = roundTop(
		Math.max(
			1,
			...points.flatMap((point) => [point.post ?? 0, point.typical ?? 0])
		)
	);
	const x = (hour: number) => EDGE + (hour / last) * (W - 2 * EDGE);
	const y = (value: number) => EDGE + (1 - value / top) * (H - 2 * EDGE);
	const own = linePath(points, (point) => point.post, x, y);
	const typical = linePath(points, (point) => point.typical, x, y);
	return (
		<figure className={cn("space-y-2.5", className)}>
			<div className="space-y-1 text-[12px] text-foreground/60 tabular-nums">
				<p aria-hidden="true" className="text-right">
					{number.format(top)}
				</p>
				<svg
					aria-labelledby={titleId}
					className="h-auto w-full overflow-visible"
					role="img"
					viewBox={`0 0 ${W} ${H}`}
				>
					<title id={titleId}>{summaryOf(points, labels)}</title>
					{[0, 0.5, 1].map((part) => (
						<line
							className="stroke-foreground/15"
							key={part}
							strokeDasharray={part === 0 ? undefined : "2 3"}
							vectorEffect="non-scaling-stroke"
							x1={EDGE}
							x2={W - EDGE}
							y1={y(top * part)}
							y2={y(top * part)}
						/>
					))}
					{typical && (
						<path
							className="stroke-foreground/45"
							d={typical}
							fill="none"
							strokeDasharray="4 3"
							strokeWidth={1.5}
							vectorEffect="non-scaling-stroke"
						/>
					)}
					{own && (
						<path
							className="stroke-foreground"
							d={own}
							fill="none"
							strokeLinejoin="round"
							strokeWidth={2}
							vectorEffect="non-scaling-stroke"
						/>
					)}
				</svg>
				<p aria-hidden="true" className="flex justify-between">
					<span>{labels.start}</span>
					<span>{ageLabel(last)}</span>
				</p>
			</div>
			<figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-foreground/60">
				<span className="flex items-center gap-1.5">
					<span
						aria-hidden="true"
						className="h-0.5 w-4 rounded-full bg-foreground"
					/>
					{labels.self}
				</span>
				{typical ? (
					<span className="flex items-center gap-1.5">
						<span
							aria-hidden="true"
							className="w-4 border-foreground/45 border-t-[1.5px] border-dashed"
						/>
						{labels.typical}
					</span>
				) : (
					<span>{labels.typicalHint}</span>
				)}
			</figcaption>
		</figure>
	);
}
