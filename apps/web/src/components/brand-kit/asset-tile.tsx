import { cn } from "@updatenight/ui/lib/utils";
import { ArrowDown } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import {
	fileSize,
	fileUrl,
	type KitAsset,
	type KitFormat,
} from "./brand-kit-data";

const pillClass =
	"inline-flex h-8 items-center gap-1 rounded-full px-3 font-medium text-[13px] outline-none transition focus-visible:ring-2 focus-visible:ring-ring";

/** Download links for one asset: "SVG 2 KB", "PNG 24 KB". */
export function DownloadPills({
	className,
	formats,
	name,
}: {
	className?: string;
	formats: readonly KitFormat[];
	name: string;
}) {
	return (
		<div className={cn("flex flex-wrap gap-1.5", className)}>
			{formats.map((format) => (
				<a
					aria-label={`Download ${name}, ${format.label}, ${fileSize(format.file)}`}
					className={cn(
						pillClass,
						"bg-background text-foreground hover:bg-frame-hover"
					)}
					download
					href={fileUrl(format.file)}
					key={format.file}
				>
					<ArrowDown aria-hidden="true" className="size-3.5" />
					{format.label}
					<span className="text-foreground/45 tabular-nums">
						{fileSize(format.file)}
					</span>
				</a>
			))}
		</div>
	);
}

/**
 * One kit file: a preview on its own fill inside a soft frame, its name and
 * its downloads below.
 */
export function AssetTile({
	asset,
	previewClassName,
	shape = "square",
}: {
	asset: KitAsset;
	previewClassName?: string;
	shape?: "square" | "wide";
}) {
	return (
		<figure className="flex flex-col rounded-3xl bg-frame p-2">
			<div
				className={cn(
					"relative flex items-center justify-center overflow-hidden rounded-[18px]",
					shape === "square" ? "aspect-square" : "aspect-[16/7]"
				)}
				style={{ backgroundColor: asset.bg }}
			>
				<Image
					alt={`Update Night ${asset.name}`}
					className={cn("h-auto w-auto object-contain", previewClassName)}
					height={512}
					src={fileUrl(asset.preview)}
					unoptimized
					width={512}
				/>
			</div>
			<figcaption className="flex flex-col gap-2.5 px-2 pt-3 pb-2">
				<span className="text-[14px] text-foreground">{asset.name}</span>
				<DownloadPills formats={asset.formats} name={asset.name} />
			</figcaption>
		</figure>
	);
}

/** A numbered chapter heading of the brand kit page. */
export function KitSection({
	children,
	id,
	index,
	intro,
	title,
}: {
	children: ReactNode;
	id: string;
	index: string;
	intro?: ReactNode;
	title: string;
}) {
	return (
		<section aria-labelledby={`${id}-title`} className="mt-20 sm:mt-28" id={id}>
			<div className="mb-8 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-end sm:gap-10">
				<h2
					className="font-medium text-[30px] text-foreground leading-[1.04] tracking-[-0.035em] sm:text-[40px]"
					id={`${id}-title`}
				>
					<span className="mr-3 text-foreground/30 tabular-nums">{index}</span>
					{title}
				</h2>
				{intro && (
					<p className="max-w-md text-[15px] text-foreground/55 leading-relaxed">
						{intro}
					</p>
				)}
			</div>
			{children}
		</section>
	);
}
