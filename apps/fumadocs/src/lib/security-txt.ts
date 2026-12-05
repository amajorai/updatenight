import { docsSiteUrl } from "./shared";

/** RFC 9116 location of the disclosure policy. */
export const SECURITY_TXT_PATH = "/.well-known/security.txt";

/**
 * The RFC 9116 body. Update Night is an A Major product, so reports go to A
 * Major's security inbox, with the same contact and expiry as ryuhq.com's
 * file; review both together. Canonical names this docs host's own copy.
 */
export function securityTxt(siteUrl: string = docsSiteUrl): string {
  return [
    "Contact: mailto:security@amajor.ai",
    "Expires: 2027-09-01T00:00:00Z",
    "Preferred-Languages: en",
    `Canonical: ${siteUrl}${SECURITY_TXT_PATH}`,
    "",
  ].join("\n");
}

export function securityTxtResponse(siteUrl?: string): Response {
  return new Response(securityTxt(siteUrl), {
    headers: {
      "Cache-Control": "public, max-age=3600",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** `/security.txt` points at the RFC 9116 location. */
export function securityTxtRedirect(): Response {
  return new Response(null, {
    headers: { Location: SECURITY_TXT_PATH },
    status: 308,
  });
}
