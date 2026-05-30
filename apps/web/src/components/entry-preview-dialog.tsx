"use client";

import { Dialog, DialogContent } from "@updatenight/ui/components/dialog";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useState } from "react";
import { EntryDetailContent } from "@/src/components/entry-detail-content";
import type { FullEntry } from "@/src/lib/fetch-entry-preview";
import { fetchEntryPreview } from "@/src/lib/fetch-entry-preview";

export interface PreviewEntry {
	_id: string;
	categories: string[];
	kind: string;
	name: string;
	ogImage?: string | null;
	slug: string;
	tagline: string;
}

type PreviewFn = (entry: PreviewEntry) => void;

const PreviewContext = createContext<PreviewFn | null>(null);

export function usePreview(): PreviewFn | null {
	return useContext(PreviewContext);
}

export function PreviewProvider({ children }: { children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const [base, setBase] = useState<PreviewEntry | null>(null);
	const [full, setFull] = useState<FullEntry | null>(null);
	const [loading, setLoading] = useState(false);

	const openPreview = useCallback((entry: PreviewEntry) => {
		setBase(entry);
		setFull(null);
		setLoading(true);
		setOpen(true);
		fetchEntryPreview(entry.kind, entry.slug).then((data) => {
			if (data) {
				setFull(data);
			}
			setLoading(false);
		});
	}, []);

	return (
		<PreviewContext.Provider value={openPreview}>
			{children}
			<Dialog onOpenChange={(o) => setOpen(o)} open={open}>
				<DialogContent className="max-h-[88vh] overflow-y-auto p-0 sm:max-w-3xl">
					{base && (
						<EntryDetailContent
							entry={full ?? { ...base, ogImage: base.ogImage ?? null }}
							isDialog
							loading={loading}
							onNavigate={() => setOpen(false)}
						/>
					)}
				</DialogContent>
			</Dialog>
		</PreviewContext.Provider>
	);
}
