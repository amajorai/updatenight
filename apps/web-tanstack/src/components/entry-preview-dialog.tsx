import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";
import { EntryDetailContent } from "@/components/entry-detail-content";
import { fetchEntryPreview } from "@/lib/fetch-entry-preview";
import type { FullEntry } from "@/lib/fetch-entry-preview";
import {
	Credenza,
	CredenzaContent,
} from "@updatenight/ui/components/credenza";

export type PreviewEntry = {
	_id: string;
	kind: string;
	slug: string;
	name: string;
	tagline: string;
	ogImage?: string;
	categories: string[];
};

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
		fetchEntryPreview({ data: { entryId: entry._id } }).then((data) => {
			if (data) setFull(data);
			setLoading(false);
		});
	}, []);

	return (
		<PreviewContext.Provider value={openPreview}>
			{children}
			<Credenza onOpenChange={(o) => setOpen(o)} open={open}>
				<CredenzaContent className="max-h-[88vh] sm:max-w-3xl overflow-y-auto p-0">
					{base && (
						<EntryDetailContent
							entry={full ?? base}
							isDialog
							loading={loading}
						/>
					)}
				</CredenzaContent>
			</Credenza>
		</PreviewContext.Provider>
	);
}
