"use client";

import { PreviewProvider } from "@/src/components/entry-preview-dialog";

export default function SkillsLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return <PreviewProvider>{children}</PreviewProvider>;
}
