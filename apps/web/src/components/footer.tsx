export default function Footer() {
	return (
		<footer className="w-full">
			<div className="container mx-auto flex max-w-6xl items-center justify-between px-4">
				<nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-foreground/60">
					<a
						className="transition-colors hover:text-foreground"
						href="https://updatenight.com/newsletter?ref=updatenight"
						rel="noopener noreferrer"
					>
						Newsletter
					</a>
					<a
						className="transition-colors hover:text-foreground"
						href="https://discord.gg/updatenight?ref=updatenight"
						rel="noopener noreferrer"
					>
						Discord
					</a>
					<a
						className="transition-colors hover:text-foreground"
						href="https://t.me/updatenight?ref=updatenight"
						rel="noopener noreferrer"
					>
						Telegram
					</a>
				</nav>
				<span className="text-[11px] text-muted-foreground/40 tabular-nums">
					&copy; {new Date().getFullYear()} Update Night
				</span>
			</div>
		</footer>
	);
}
