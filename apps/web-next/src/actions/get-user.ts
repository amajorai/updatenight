import { getServerSession } from "@/src/lib/auth-server";

export function getUser() {
	return getServerSession();
}
