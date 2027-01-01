import {
	LegalLink,
	type LegalSection,
	List,
	MailLink,
	P,
	Table,
} from "./legal-doc";
import { OPERATOR, OPERATOR_ADDRESS, TERMS_PATH } from "./legal-meta";

export const PRIVACY_INTRO = (
	<P>
		This policy explains what personal data {OPERATOR}, a company registered in
		Singapore ("we", "us"), collects when you use Update Night at
		updatenight.com, its apps, browser extension, command line tool, MCP server
		and emails, why we collect it, who we share it with and the choices you
		have. We follow Singapore's Personal Data Protection Act 2012 (PDPA).
	</P>
);

const COLLECTED = [
	[
		"Account",
		"Name, username, email address, password (stored only as a hash), role and the date you joined.",
		"You, when you sign up. Or GitHub or Google, when you sign in with them: your name, email and avatar.",
	],
	[
		"Profile",
		"Photo, display name, headline, bio, location, skills, website, whether you are open to work. If you turn on the world map, the country or city you pick for it, which anyone can see.",
		"You, if you fill them in. Or your public GitHub profile, the links you give us or a resume, if you choose to fill it from there. We save only what you pick, and we do not keep the resume file.",
	],
	[
		"Your content",
		"Posts, articles, replies, projects, stacks, events, reports, tool requests, brand claims, follows, saves and what is in Saved, including pages you save with the browser extension.",
		"You.",
	],
	[
		"Linked accounts",
		"If you link a Bluesky or Mastodon account: its name and address, the permission to post there (a Bluesky app password or a Mastodon access token, stored encrypted), and which posts we sent there and whether that worked.",
		"You, and the network you link.",
	],
	[
		"Direct messages",
		"If you use direct messages: the messages, who they are between, when they were sent and read, who you blocked and who may write to you. They are not end-to-end encrypted.",
		"You, and the people who write to you.",
	],
	[
		"Sign-in sessions",
		"IP address, browser and device type of each signed-in session, and the tokens of signed-in apps.",
		"Your browser or app.",
	],
	[
		"Usage",
		"Pages and items you view, search counts, how you react to the feed. Stored with your account if signed in, or a one-way hash of your IP address if not. The view of a post, story or profile also keeps your country.",
		"Your browser.",
	],
	[
		"Newsletter",
		"Email address, when you subscribed, confirmed or left, and whether each issue was opened and which links were clicked.",
		"You, and the emails we send.",
	],
	[
		"Payments",
		"Your plan, its status and payment dates. Card details go to Polar and never reach us.",
		"Polar.",
	],
	[
		"AI chat",
		"The messages you send to the assistant, to answer them. We do not store the conversation.",
		"You.",
	],
	[
		"Command line tool",
		"Total token counts and costs per day, only if you turn on usage sharing.",
		"The tool on your computer.",
	],
	[
		"Error reports",
		"The error, the page, your browser and device, and your account id if you are signed in.",
		"Your browser.",
	],
	[
		"Tool makers",
		"The public business email address of a company in the catalog, so we can invite it to claim its page.",
		"The company's public website.",
	],
] as const;

const PROCESSORS = [
	[
		"Amazon Web Services (Lightsail, Singapore)",
		"Hosts our servers and databases.",
	],
	[
		"Amazon Simple Email Service",
		"Delivers our emails, sent from our own useSend server.",
	],
	[
		"Cloudflare",
		"Network and security, the bot check on sign-up and sign-in (Turnstile), storage of photos and images (R2), and our email inbox.",
	],
	["Polar", "Takes payments and runs subscriptions as the seller of record."],
	["GitHub and Google", "Sign-in, only if you choose it."],
	[
		"OpenCode and Google (Gemini)",
		"Answer AI chat messages, make the search index and check new public posts for spam and abuse. They get the text you wrote, not your account.",
	],
	[
		"Anthropic",
		"Reads public web pages to fill in catalog listings. It gets no user data.",
	],
] as const;

const RETENTION = [
	["Account, profile and content", "Until you delete them or your account."],
	[
		"Photos of posts",
		"When you delete a post or take a photo out of it, the photo stops being public within a minute. If an article of yours still shows it, it stays public until the article goes too. The file itself is not deleted: it stays in our storage, at an address only we know, until your account is deleted.",
	],
	[
		"Saved drafts of posts and articles",
		"Until you post or delete them, or your account is deleted. Only you can read them.",
	],
	[
		"Direct messages",
		"Until both people delete them, or one of the two accounts is deleted. The copy in a report stays as long as we need it to review the report and keep the service safe.",
	],
	[
		"Linked accounts",
		"The permission to post: until you unlink the account or your account here is deleted. The list of what we sent: until your account here is deleted.",
	],
	["Sign-in sessions", "Until you sign out or the session expires."],
	["Page and item views", "90 days."],
	["Feed reactions", "180 days."],
	["Search counts", "7 days."],
	[
		"Newsletter address",
		"While you are subscribed. After you leave we keep the address marked as unsubscribed, so we never email it again, unless you ask us to delete it.",
	],
	["Payment records", "As long as tax and accounting law requires."],
	[
		"Error reports and server logs",
		"Only as long as we need them to fix problems and keep the service safe.",
	],
	[
		"Backups",
		"Deleted data can stay in backups for a short time before they are replaced.",
	],
] as const;

const COOKIES = [
	[
		"__Secure-better-auth.*",
		"Keeps you signed in and protects sign-in. Set only on updatenight.com.",
		"Until you sign out or the session expires.",
		"Needed",
	],
	[
		"un_ref",
		"Remembers the referral link you arrived from, so the person who invited you gets credit.",
		"60 days.",
		"Needed for referrals",
	],
	[
		"un-tz",
		"Remembers your time zone, so dates and times show in it.",
		"1 year.",
		"Needed",
	],
] as const;

export const PRIVACY_SECTIONS: readonly LegalSection[] = [
	{
		id: "collect",
		title: "What we collect",
		body: (
			<>
				<P>
					We collect only what the service needs. You can browse the catalog and
					the news without an account.
				</P>
				<Table
					caption="The data we collect"
					head={["Data", "What it is", "Where it comes from"]}
					rows={COLLECTED}
				/>
			</>
		),
	},
	{
		id: "use",
		title: "Why we use it",
		body: (
			<>
				<List
					items={[
						"To run your account and show your profile and content to the people you share it with.",
						"To send a post to the accounts you linked, when you pick them for that post.",
						"To keep the service safe: stop bots, spam and abuse, and enforce limits.",
						"To answer AI chat messages and run search.",
						"To take payments and give you the plan you paid for.",
						"To send emails your account needs, emails about replies, new followers and jobs that fit you until you turn them off, and the newsletter if you asked for it.",
						"To see which pages and features are used, so we can improve them.",
						"To meet legal duties, such as tax records.",
					]}
				/>
				<P>
					We do not sell your personal data, and we do not use it for
					advertising. Sponsored places on the site are the same for everyone
					and do not use your data.
				</P>
				<P>
					We count visits with our own analytics server, which sets no cookies
					and keeps no IP addresses.
				</P>
			</>
		),
	},
	{
		id: "share",
		title: "Who we share it with",
		body: (
			<>
				<P>
					We share data only with the companies that help us run the service,
					for the purposes below, and under contracts that keep it safe.
				</P>
				<Table
					caption="The companies that process data for us"
					head={["Company", "What they do for us"]}
					rows={PROCESSORS}
				/>
				<P>
					A direct message is shown only to the two people in the conversation.
					If one of them reports a message, our admins get a copy of it and of
					up to three messages before it.
				</P>
				<P>
					If you link a Bluesky or Mastodon account and pick it for a post, we
					send the text of that post and a link to it to that network. The copy
					there follows that network's own privacy policy. Deleting the post
					here does not delete the copy.
				</P>
				<P>
					Your public profile and public content can be seen by anyone, and by
					search engines. We may also share data when the law requires it, to
					protect people from harm, or if the service moves to another company,
					in which case we tell you first.
				</P>
			</>
		),
	},
	{
		id: "transfers",
		title: "Where your data is stored",
		body: (
			<P>
				Our servers and databases are in Singapore. Some of the companies above
				process data in other countries, mostly the United States. When data
				leaves Singapore, we make sure it is protected to a standard comparable
				to the PDPA.
			</P>
		),
	},
	{
		id: "retention",
		title: "How long we keep it",
		body: (
			<Table
				caption="How long we keep each kind of data"
				head={["Data", "How long"]}
				rows={RETENTION}
			/>
		),
	},
	{
		id: "cookies",
		title: "Cookies and local storage",
		body: (
			<>
				<P>
					We use no advertising or tracking cookies, so we do not show a cookie
					banner. These are the cookies we set:
				</P>
				<Table
					caption="The cookies we set"
					head={["Cookie", "What it does", "How long", "Type"]}
					rows={COOKIES}
				/>
				<P>
					The site also keeps some things in your browser's storage, such as
					your theme, what you have typed but not posted, and copies of pages
					for offline use. They stay on your device, and you can clear them in
					your browser settings. A post you keep with Save draft is stored in
					your account instead, and so is an article while you write it.
					Cloudflare's bot check may set its own cookie when it runs.
				</P>
			</>
		),
	},
	{
		id: "rights",
		title: "Your rights",
		body: (
			<>
				<P>Under the PDPA, and the privacy law where you live, you can:</P>
				<List
					items={[
						"Ask for a copy of the personal data we hold about you, and how we used it in the last year.",
						"Ask us to correct data that is wrong. You can change most of it yourself on your profile and settings pages.",
						"Withdraw your consent to an email or a use of your data. Some features may stop working if you do.",
						"Ask us to delete your data, or to stop using it.",
						"Complain to Singapore's Personal Data Protection Commission, or the data protection authority where you live.",
					]}
				/>
				<P>
					Email <MailLink /> from the address on your account. We answer within
					30 days, and we may ask you to prove the account is yours.
				</P>
			</>
		),
	},
	{
		id: "delete",
		title: "Deleting your account",
		body: (
			<P>
				To delete your account, email <MailLink /> from the address on the
				account. We delete your account, profile and content within 30 days and
				tell you when it is done. We keep only what the law asks us to, such as
				payment records. Cancel a paid plan first from your account page, so it
				does not renew. To stop the newsletter, use the unsubscribe link in any
				issue. If you linked a Bluesky or Mastodon account, we delete the
				permission we stored, but it stays valid on that network until you
				remove it there: delete the app password in Bluesky, or remove Update
				Night from the authorized apps in Mastodon. Posts we sent there stay
				until you delete them there.
			</P>
		),
	},
	{
		id: "security",
		title: "Security",
		body: (
			<P>
				Data travels over HTTPS. Passwords are stored only as hashes. Access to
				our servers and databases is limited to the people who run them. No
				service is perfectly secure. If a breach puts your data at risk, we tell
				you and the authorities as the law requires.
			</P>
		),
	},
	{
		id: "children",
		title: "Children",
		body: (
			<P>
				Update Night is not for children under 13, and we do not knowingly
				collect their data. If you think a child has given us data, email us and
				we will delete it.
			</P>
		),
	},
	{
		id: "changes",
		title: "Changes to this policy",
		body: (
			<P>
				When we change this policy we change the date at the top. For a change
				that matters, we tell you by email or on the site before it applies.
			</P>
		),
	},
	{
		id: "contact",
		title: "Contact",
		body: (
			<List
				items={[
					<>
						Privacy questions and requests, including for our data protection
						officer: <MailLink />
					</>,
					<>
						Post: {OPERATOR}, {OPERATOR_ADDRESS}
					</>,
				]}
			/>
		),
	},
];

export const PRIVACY_RELATED = (
	<p>
		Related pages: <LegalLink href={TERMS_PATH}>Terms of Service</LegalLink>,{" "}
		<LegalLink href="/docs/extension/privacy">
			Browser extension privacy
		</LegalLink>
		, <LegalLink href="/pricing">Pricing</LegalLink>
	</p>
);
