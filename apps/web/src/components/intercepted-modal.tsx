"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";

const ModalCloseContext = createContext<(() => void) | null>(null);

export function useModalClose() {
	return useContext(ModalCloseContext);
}

export function InterceptedModal({ children }: { children: React.ReactNode }) {
	const router = useRouter();

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				router.back();
			}
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [router]);

	return (
		<ModalCloseContext.Provider value={() => router.back()}>
			<div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-dismiss */}
				{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: backdrop click-to-dismiss */}
				{/* biome-ignore lint/a11y/noStaticElementInteractions: backdrop click-to-dismiss */}
				<div
					className="absolute inset-0 bg-black/50 backdrop-blur-sm"
					onClick={() => router.back()}
				/>
				<div className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-background shadow-2xl sm:rounded-2xl">
					{children}
				</div>
			</div>
		</ModalCloseContext.Provider>
	);
}
