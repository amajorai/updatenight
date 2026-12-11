import { fetchReportsAction } from "./actions";
import { ReportsList } from "./reports-client";

export default async function AdminReportsPage() {
	const items = await fetchReportsAction("open");
	return <ReportsList items={items} />;
}
