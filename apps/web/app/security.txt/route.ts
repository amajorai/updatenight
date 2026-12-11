import { securityTxtRedirect } from "@/src/docs/lib/security-txt";

export function GET(): Response {
	return securityTxtRedirect();
}
