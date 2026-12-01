const GITHUB_ORG_RE = /^https?:\/\/github\.com\/([^/]+)/;
const PROTOCOL_RE = /^https?:\/\//;
const URL_PATH_RE = /\/.*$/;

export async function resolveBrandLogo(
	brandWebsite?: string,
	repoUrl?: string
): Promise<string | undefined> {
	// GitHub org avatar takes priority when we have a repo URL
	if (repoUrl) {
		const m = GITHUB_ORG_RE.exec(repoUrl);
		if (m) {
			return `https://github.com/${m[1]}.png`;
		}
	}
	if (!brandWebsite) {
		return;
	}

	// Strip protocol to get domain
	const domain = brandWebsite.replace(PROTOCOL_RE, "").replace(URL_PATH_RE, "");

	// Try favicon.ico first
	for (const path of ["/favicon.ico", "/apple-touch-icon.png"]) {
		try {
			const res = await fetch(`https://${domain}${path}`, { method: "HEAD" });
			if (res.ok) {
				return `https://${domain}${path}`;
			}
		} catch {
			// try next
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
