"use client";

import { AdminFormDialog } from "@updatenight/ui/components/admin/admin-form-dialog";
import { NewsForm } from "@updatenight/ui/components/admin/news/news-form";
import {
	emptyNewsForm,
	type NewsInput,
	type NewsRow,
	newsToFormValues,
} from "@updatenight/ui/lib/admin/news";

const NEWS_DIALOG_CLASS = "max-h-[90vh] overflow-y-auto sm:max-w-xl";

interface NewsDialogProps {
	error: string | null;
	onClose: () => void;
	onSubmit: (values: NewsInput) => Promise<void>;
	saving: boolean;
}

export function CreateNewsDialog({
	open,
	...form
}: NewsDialogProps & { open: boolean }) {
	return (
		<AdminFormDialog
			className={NEWS_DIALOG_CLASS}
			onClose={form.onClose}
			open={open}
			title="New news item"
		>
			<NewsForm
				error={form.error}
				initial={emptyNewsForm()}
				key={String(open)}
				onCancel={form.onClose}
				onSubmit={form.onSubmit}
				saving={form.saving}
				submitLabel="Create"
			/>
		</AdminFormDialog>
	);
}

export function EditNewsDialog({
	item,
	...form
}: NewsDialogProps & { item: NewsRow | null }) {
	return (
		<AdminFormDialog
			className={NEWS_DIALOG_CLASS}
			onClose={form.onClose}
			open={item !== null}
			title={`Edit news item: ${item?.title ?? ""}`}
		>
			{item && (
				<NewsForm
					error={form.error}
					initial={newsToFormValues(item)}
					key={item._id}
					onCancel={form.onClose}
					onSubmit={form.onSubmit}
					saving={form.saving}
					submitLabel="Save changes"
				/>
			)}
		</AdminFormDialog>
	);
}
