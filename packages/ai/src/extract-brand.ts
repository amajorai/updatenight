const GITHUB_ORG_RE = /^https?:\/\/github\.com\/([^/]+)/;
const PROTOCOL_RE = /^https?:\/\//;
const URL_PATH_RE = /\/.*$/;

/**
 * True when the URL answers with an image. A site can answer /favicon.ico
 * with an HTML page (a CDN challenge), and a GitHub owner can be gone; such
 * a URL saved as a logo shows as a broken image.
 */
async function isImageUrl(url: string): Promise<boolean> {
	try {
		const res = await fetch(url, {
			method: "HEAD",
			redirect: "follow",
			signal: AbortSignal.timeout(5000),
		});
		const type = res.headers.get("content-type") ?? "";
		return res.ok && type.toLowerCase().startsWith("image/");
	} catch {
		return false;
	}
}

export async function resolveBrandLogo(
	brandWebsite?: string,
	repoUrl?: string
): Promise<string | undefined> {
	// GitHub org avatar takes priority when we have a repo URL
	if (repoUrl) {
		const m = GITHUB_ORG_RE.exec(repoUrl);
		const avatar = m ? `https://github.com/${m[1]}.png` : undefined;
		if (avatar && (await isImageUrl(avatar))) {
			return avatar;
		}
	}
	if (!brandWebsite) {
		return;
	}

	// Strip protocol to get domain
	const domain = brandWebsite.replace(PROTOCOL_RE, "").replace(URL_PATH_RE, "");

	for (const path of ["/favicon.ico", "/apple-touch-icon.png"]) {
		const url = `https://${domain}${path}`;
		if (await isImageUrl(url)) {
			return url;
		}
	}
	return;
}

export interface ExtractedBrandData {
	brandName?: string;
	brandWebsite?: string;
	priceEstimate?: string;
}

export async function resolveBrandId(
	brandData: ExtractedBrandData,
	repoUrl?: string
): Promise<string | undefined> {
	if (!brandData.brandName) {
		return;
	}
	const { Brand } = await import("@updatenight/db");
	const brandSlug = brandData.brandName
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	const existing = await Brand.findOne({ slug: brandSlug });
	if (existing) {
		return existing._id.toString();
	}
	const logo = await resolveBrandLogo(brandData.brandWebsite, repoUrl);
	const created = await Brand.create({
		name: brandData.brandName,
		slug: brandSlug,
		website: brandData.brandWebsite,
		logo,
	});
	return created._id.toString();
}
