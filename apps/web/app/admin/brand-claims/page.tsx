import { fetchBrandClaimsAction } from "./actions";
import { BrandClaimsList } from "./claims-client";

export default async function AdminBrandClaimsPage() {
	const items = await fetchBrandClaimsAction();
	return <BrandClaimsList items={items} />;
}
