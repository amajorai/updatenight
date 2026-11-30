"use client";

import { type ComponentType, createContext, useContext } from "react";

/**
 * Image adapter for the agent view. Every image the agent view draws goes
 * through `AgentImage`, so each app can plug in its own image component
 * (Next.js passes one built on `next/image`, TanStack uses the plain `<img>`
 * default).
 */
export interface AgentImageProps {
	alt: string;
	className?: string;
	draggable?: boolean;
	/** Fill the nearest positioned parent instead of using width and height. */
	fill?: boolean;
	height?: number;
	src: string;
	width?: number;
}

export type AgentImageComponent = ComponentType<AgentImageProps>;

function PlainAgentImage({ fill, ...props }: AgentImageProps) {
	return (
		// biome-ignore lint/performance/noImgElement: framework neutral default, apps pass their own image component
		<img
			{...props}
			decoding="async"
			loading="lazy"
			style={
				fill
					? { position: "absolute", inset: 0, width: "100%", height: "100%" }
					: undefined
			}
		/>
	);
}

const AgentImageContext = createContext<AgentImageComponent>(PlainAgentImage);

export const AgentImageProvider = AgentImageContext.Provider;

export function AgentImage(props: AgentImageProps) {
	const ImageComponent = useContext(AgentImageContext);
	return <ImageComponent {...props} />;
}
