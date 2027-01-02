import { notFound } from "next/navigation";

import { getPageImage, source } from "@/src/docs/lib/source";
import { renderOg } from "../../og-render";
import { OgDocs } from "../../og-templates-docs";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
export const revalidate = false;

export async function GET(
	_req: Request,
	{ params }: RouteContext<"/og/docs/[...slug]">
) {
	const { slug } = await params;
	const page = source.getPage(slug.slice(0, -1));
	if (!page) {
		notFound();
	}

	return renderOg(
		<OgDocs
			description={page.data.description}
			seed={page.url}
			title={page.data.title}
		/>
	);
}

export function generateStaticParams() {
	return source.getPages().map((page) => ({
		lang: page.locale,
		slug: getPageImage(page).segments,
	}));
}
