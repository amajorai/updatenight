"use client";

import {
	type BrandsApi,
	BrandsView,
} from "@updatenight/ui/components/admin/brands/brands-view";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	bulkDeleteBrandsAction,
	bulkVerifyBrandsAction,
	createBrandAction,
	deleteBrandAction,
	fetchAdminBrandsAction,
	updateBrandAction,
} from "./actions";

const brandsApi = guardActions<BrandsApi>({
	bulkDelete: bulkDeleteBrandsAction,
	bulkVerify: bulkVerifyBrandsAction,
	create: createBrandAction,
	fetchAll: fetchAdminBrandsAction,
	remove: deleteBrandAction,
	update: updateBrandAction,
});

export default function AdminBrandsPage() {
	return <BrandsView api={brandsApi} title="Publishers" />;
}
