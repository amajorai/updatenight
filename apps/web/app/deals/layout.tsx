import { Bricolage_Grotesque } from "next/font/google";
import type { ReactNode } from "react";
import "@/src/components/deals/deals.css";

// The display face of the deals pages: campaign name, discounts and prices
// only (class un-display). Everything else stays Geist.
const display = Bricolage_Grotesque({
	subsets: ["latin"],
	axes: ["opsz", "wdth"],
	variable: "--font-display",
	display: "swap",
});

export default function DealsLayout({ children }: { children: ReactNode }) {
	return <div className={display.variable}>{children}</div>;
}
