const REGEX_SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

/**
 * Matches a stored website URL on the domain or one of its subdomains:
 * "https://acme.dev", "https://www.acme.dev/about", "http://docs.acme.dev:8080".
 */
export function domainUrlPattern(domain: string): RegExp {
	const escaped = domain.trim().toLowerCase().replace(REGEX_SPECIAL_RE, "\\$&");
	return new RegExp(
		`^https?://(?:[^/?#]*\\.)?${escaped}(?::\\d+)?(?:[/?#]|$)`,
		"i"
	);
}
