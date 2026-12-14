import { isAdminViewer } from "../viewer";
import { fetchBrandClaimsAction } from "./actions";
import { BrandClaimsList } from "./claims-client";

export default async function AdminBrandClaimsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const items = await fetchBrandClaimsAction();
	return <BrandClaimsList items={items} />;
}
