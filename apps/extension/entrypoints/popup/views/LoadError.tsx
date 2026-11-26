interface Props {
	message: string;
	onRetry: () => void;
}

export function LoadError({ message, onRetry }: Props) {
	return (
		<div className="empty-state" role="alert">
			<div>{message}</div>
			<button className="btn-ghost" onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}
