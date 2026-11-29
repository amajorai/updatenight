import type { ReactNode } from "react";
import { JsonLd } from "@/src/components/json-ld";
import {
	organizationJsonLd,
	websiteJsonLd,
} from "@/src/lib/seo/structured-data";

/** Organization and WebSite (sitelinks search box) structured data on home. */
export default function HomeLayout({ children }: { children: ReactNode }) {
	return (
		<>
			<JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
			{children}
		</>
	);
}
