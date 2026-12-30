"use client";

import type {
	ComponentDemoId,
	ComponentPreview as PreviewDefinition,
} from "@updatenight/types";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@updatenight/ui/components/accordion";
import {
	Alert,
	AlertDescription,
	AlertTitle,
} from "@updatenight/ui/components/alert";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@updatenight/ui/components/card";
import { Input } from "@updatenight/ui/components/input";
import { Progress } from "@updatenight/ui/components/progress";
import { Switch } from "@updatenight/ui/components/switch";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@updatenight/ui/components/tabs";
import { Check } from "lucide-react";
import { useId } from "react";
import { useFailedPictures } from "@/src/components/use-failed-pictures";
import { componentMediaUrl } from "@/src/lib/component-media";

interface ComponentPreviewProps {
	autoPlay?: boolean;
	className?: string;
	compact?: boolean;
	detail?: boolean;
	fallbackImage?: string;
	name: string;
	preview?: PreviewDefinition;
}

function Demo({
	demoId,
	idPrefix,
}: {
	demoId: ComponentDemoId;
	idPrefix: string;
}) {
	switch (demoId) {
		case "accordion":
			return (
				<Accordion className="w-full max-w-sm">
					<AccordionItem value="item-1">
						<AccordionTrigger>What is included?</AccordionTrigger>
						<AccordionContent>
							Composable pieces, ready to adapt.
						</AccordionContent>
					</AccordionItem>
					<AccordionItem value="item-2">
						<AccordionTrigger>Can I customize it?</AccordionTrigger>
						<AccordionContent>
							Yes. The source belongs in your app.
						</AccordionContent>
					</AccordionItem>
				</Accordion>
			);
		case "alert":
			return (
				<Alert className="w-full max-w-sm">
					<Check />
					<AlertTitle>Component is ready</AlertTitle>
					<AlertDescription>
						Preview the state before you install.
					</AlertDescription>
				</Alert>
			);
		case "badge":
			return (
				<div className="flex flex-wrap items-center justify-center gap-2">
					<Badge>New</Badge>
					<Badge variant="secondary">Open source</Badge>
					<Badge variant="outline">v2.4</Badge>
				</div>
			);
		case "button":
			return (
				<div className="flex flex-wrap items-center justify-center gap-2">
					<Button>Get started</Button>
					<Button variant="outline">View docs</Button>
				</div>
			);
		case "card":
			return (
				<Card className="w-full max-w-sm">
					<CardHeader>
						<CardTitle>Starter plan</CardTitle>
						<CardDescription>A calm card with a clear action.</CardDescription>
					</CardHeader>
					<CardContent className="font-semibold text-2xl">$12</CardContent>
					<CardFooter>
						<Button className="w-full">Choose plan</Button>
					</CardFooter>
				</Card>
			);
		case "input":
			return (
				<div className="w-full max-w-sm">
					<label
						className="mb-2 block text-left font-medium text-sm"
						htmlFor={`${idPrefix}-email`}
					>
						Email address
					</label>
					<Input
						id={`${idPrefix}-email`}
						placeholder="you@example.com"
						type="email"
					/>
				</div>
			);
		case "progress":
			return (
				<div className="w-full max-w-sm">
					<div className="mb-2 flex items-center justify-between text-sm">
						<span>Uploading files</span>
						<span className="text-muted-foreground">68%</span>
					</div>
					<Progress aria-label="Upload progress" value={68} />
				</div>
			);
		case "switch":
			return (
				<div className="flex items-center gap-3">
					<Switch defaultChecked id={`${idPrefix}-notifications`} />
					<label className="text-sm" htmlFor={`${idPrefix}-notifications`}>
						Email notifications
					</label>
				</div>
			);
		case "tabs":
			return (
				<Tabs className="w-full max-w-sm" defaultValue="overview">
					<TabsList className="w-full">
						<TabsTrigger value="overview">Overview</TabsTrigger>
						<TabsTrigger value="activity">Activity</TabsTrigger>
					</TabsList>
					<TabsContent
						className="pt-3 text-muted-foreground text-sm"
						value="overview"
					>
						A compact tab layout with a clear active state.
					</TabsContent>
					<TabsContent
						className="pt-3 text-muted-foreground text-sm"
						value="activity"
					>
						Recent updates appear here.
					</TabsContent>
				</Tabs>
			);
		default: {
			const unsupportedDemo: never = demoId;
			return unsupportedDemo;
		}
	}
}

function getPreviewContainerSize(detail: boolean, compact: boolean): string {
	if (detail) {
		return "min-h-[360px] p-5 sm:min-h-[460px]";
	}
	if (compact) {
		return "h-full min-h-0 p-2";
	}
	return "min-h-52 p-5 sm:min-h-60";
}

function getMediaSize(detail: boolean, compact: boolean): string {
	if (detail) {
		return "min-h-[240px] sm:min-h-[460px]";
	}
	if (compact) {
		return "h-full min-h-0";
	}
	return "min-h-52";
}

/**
 * A picture on the detail page keeps its own shape on a phone: a tall
 * minimum there would crop a wide picture at both sides.
 */
function getPictureSize(detail: boolean, compact: boolean): string {
	return detail ? "sm:min-h-[460px]" : getMediaSize(detail, compact);
}

const safeMediaUrl = componentMediaUrl;

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

function safeBackground(value: string | undefined): string | undefined {
	return value && HEX_COLOUR.test(value) ? value : undefined;
}

function previewMediaUrl(
	preview: PreviewDefinition | undefined
): string | undefined {
	if (preview?.type !== "image" && preview?.type !== "video") {
		return;
	}
	return safeMediaUrl(preview.url);
}

export function ComponentPreview({
	preview,
	fallbackImage,
	name,
	detail = false,
	compact = false,
	autoPlay,
	className,
}: ComponentPreviewProps) {
	const idPrefix = useId().replaceAll(":", "");
	const { usable, watch } = useFailedPictures();
	const shouldAutoPlay = autoPlay ?? !(detail || compact);
	const sizeClass = getMediaSize(detail, compact);
	if (preview?.type === "demo") {
		return (
			<div
				className={`flex items-center justify-center rounded-xl bg-background ${getPreviewContainerSize(detail, compact)} ${className ?? ""}`}
			>
				<Demo demoId={preview.demoId} idPrefix={idPrefix} />
			</div>
		);
	}

	const previewUrl = usable(previewMediaUrl(preview));
	const safeFallbackImage = usable(safeMediaUrl(fallbackImage));
	const mediaUrl = previewUrl ?? safeFallbackImage;
	if (!mediaUrl) {
		return (
			<div
				className={`flex w-full ${sizeClass} items-center justify-center rounded-xl bg-frame px-5 text-center font-display text-2xl text-frame-ink/75 leading-none ${className ?? ""}`}
			>
				{/* No preview, or its file is gone: the name stands in for the picture. */}
				{name}
			</div>
		);
	}

	if (preview?.type === "video" && previewUrl) {
		return (
			<video
				aria-label={`${name} component preview`}
				autoPlay={shouldAutoPlay}
				className={`max-h-full w-full rounded-xl bg-background object-cover ${sizeClass} ${className ?? ""}`}
				controls={detail || !shouldAutoPlay}
				loop={shouldAutoPlay}
				muted
				playsInline
				poster={safeFallbackImage}
				src={mediaUrl}
			/>
		);
	}

	const background =
		preview?.type === "image" && previewUrl
			? safeBackground(preview.background)
			: undefined;
	if (background && previewUrl) {
		// A photo of the live demo: show all of it on its own colour, uncropped.
		return (
			<div
				className={`flex w-full items-center justify-center overflow-hidden ${compact ? "" : "rounded-xl p-4"} ${sizeClass} ${className ?? ""}`}
				style={{ backgroundColor: background }}
			>
				{/* biome-ignore lint/performance/noImgElement: captured previews are served from the asset bucket */}
				{/* biome-ignore lint/correctness/useImageSize: sized by the card */}
				<img
					alt={`${name} component preview`}
					className="max-h-full max-w-full object-contain"
					loading="lazy"
					{...watch(previewUrl)}
				/>
			</div>
		);
	}

	return (
		// biome-ignore lint/performance/noImgElement: component preview URLs are supplied by library contributors
		// biome-ignore lint/correctness/useImageSize: gallery media uses responsive container sizing
		<img
			alt={`${name} component preview`}
			className={`w-full rounded-xl bg-background object-cover ${getPictureSize(detail, compact)} ${className ?? ""}`}
			loading="lazy"
			{...watch(mediaUrl)}
		/>
	);
}
