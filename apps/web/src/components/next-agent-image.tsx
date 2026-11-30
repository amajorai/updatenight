"use client";

import type { AgentImageProps } from "@updatenight/ui/components/agent-elements/agent-image";
import NextImage from "next/image";

/** Agent view images through next/image (unoptimized: blob and data URLs). */
export function NextAgentImage(props: AgentImageProps) {
	return <NextImage {...props} unoptimized />;
}
