import {
	Caps,
	LegalLink,
	type LegalSection,
	List,
	MailLink,
	P,
} from "./legal-doc";
import {
	LEGAL_EMAIL,
	OPERATOR,
	OPERATOR_ADDRESS,
	PRIVACY_PATH,
} from "./legal-meta";

export const TERMS_INTRO = (
	<P>
		These terms are an agreement between you and {OPERATOR}, a company
		registered in Singapore ("we", "us"), which runs Update Night at
		updatenight.com, its apps, browser extension, command line tool, MCP server
		and emails (together, "the service"). By using the service you agree to
		these terms. If you do not agree, do not use the service.
	</P>
);

export const TERMS_SECTIONS: readonly LegalSection[] = [
	{
		id: "service",
		title: "The service",
		body: (
			<>
				<P>
					Update Night is a social network for builders. You can browse a public
					catalog of developer tools, agent skills, MCP servers and component
					libraries, read AI developer news, share what you build, follow
					others, save items to your library, chat with an AI assistant and get
					a newsletter.
				</P>
				<P>
					Most of the service is free. Some features need an account, and some
					need a paid plan. We may add, change or remove features over time.
				</P>
			</>
		),
	},
	{
		id: "accounts",
		title: "Accounts",
		body: (
			<>
				<P>
					You can browse without an account. To post, save or use the AI
					assistant you need one. When you create an account:
				</P>
				<List
					items={[
						"You must be at least 13 years old, and old enough to agree to these terms where you live.",
						"Give a real email address and keep it up to date. We use it to confirm your account and to reach you.",
						"Keep your password and sign-in methods safe. You are responsible for what happens under your account.",
						"Do not share your account, sell it or make accounts to get around a limit or a ban.",
						"Your username must not pretend to be another person, brand or project.",
					]}
				/>
				<P>
					If you use the account for a company or a team, you confirm you may
					agree to these terms for it.
				</P>
			</>
		),
	},
	{
		id: "your-content",
		title: "Your content and the licence you give us",
		body: (
			<>
				<P>
					"Your content" is what you post or upload: posts and replies,
					projects, stacks, events, reports, tool requests, brand claims, your
					profile, photos, and what you save to your library.
				</P>
				<P>
					You keep ownership of your content. You give us a worldwide,
					non-exclusive, royalty-free licence to host, store, copy, show, format
					and share your content, only to run, show and improve the service,
					including in feeds, search, embeds, share cards, the newsletter and
					our social accounts. The licence ends when you delete the content or
					your account, except for copies others already shared and backups we
					keep for a short time.
				</P>
				<P>
					Content you mark private, such as your library, stays visible only to
					you and the people you share it with.
				</P>
				<P>
					You confirm you have the rights to what you post, and that it does not
					break these terms or the law.
				</P>
			</>
		),
	},
	{
		id: "catalog",
		title: "The catalog and listings",
		body: (
			<>
				<P>
					The catalog lists tools made by other people and companies. Listings
					come from public sources, from our team and from our users. We try to
					keep them correct, but we do not check every claim and we do not
					endorse the tools.
				</P>
				<P>
					If you make a tool, you can claim its page and update it. A claim must
					be made by the tool's owner or with their permission. Sponsored and
					featured places are marked as such.
				</P>
			</>
		),
	},
	{
		id: "acceptable-use",
		title: "Acceptable use",
		body: (
			<>
				<P>When you use the service, do not:</P>
				<List
					items={[
						"Break the law, or help someone else break it.",
						"Post spam, scams, malware, or links that hide where they go.",
						"Harass, threaten or abuse people, or post hate speech.",
						"Post sexual content involving minors, or other people's private data.",
						"Copy someone else's work without the right to, or pretend to be someone else.",
						"Scrape, crawl or copy the service in bulk outside our public feeds, sitemaps and API terms.",
						"Get around limits, quotas, paywalls, bot checks or bans.",
						"Attack, overload or probe the service, or try to reach data that is not yours.",
						"Use the AI assistant to make content that breaks these rules.",
					]}
				/>
				<P>
					We may remove content and limit or close accounts that break these
					rules. You can report content or a user from its page.
				</P>
			</>
		),
	},
	{
		id: "ai",
		title: "AI features",
		body: (
			<P>
				The AI assistant and AI search use models run by other companies (see
				the <LegalLink href={PRIVACY_PATH}>Privacy Policy</LegalLink>). AI
				answers can be wrong or out of date. Check them before you rely on them.
				You are responsible for how you use what the assistant writes. Free and
				paid plans have daily or weekly limits on AI use.
			</P>
		),
	},
	{
		id: "paid-plans",
		title: "Paid plans, billing and refunds",
		body: (
			<>
				<P>
					Prices and what each plan includes are on the{" "}
					<LegalLink href="/pricing">pricing page</LegalLink>. Payments are
					handled by Polar, which acts as the seller of record and may add tax
					where the law asks for it.
				</P>
				<List
					items={[
						"Monthly and yearly plans renew on their own at the end of each period until you cancel.",
						"You can cancel any time from your account page. You keep the plan until the end of the period you paid for.",
						"If we change a price, the new price applies from your next renewal, and we tell you before it does.",
						`You can ask for a full refund within 7 days of a payment, with no questions asked. Email ${LEGAL_EMAIL}.`,
						"Sponsorships, featured listings and fast-track reviews are services we deliver. If we cannot deliver what you paid for, we refund the part we did not deliver.",
					]}
				/>
				<P>
					Nothing in this section takes away rights you have under consumer law
					where you live.
				</P>
			</>
		),
	},
	{
		id: "emails",
		title: "Emails and the newsletter",
		body: (
			<P>
				We send emails your account needs, such as sign-up confirmation,
				password resets, receipts and notices about these terms. The newsletter
				is sent only after you confirm your address, and every issue has a
				one-click unsubscribe link.
			</P>
		),
	},
	{
		id: "third-parties",
		title: "Other sites and services",
		body: (
			<P>
				The service links to sites, tools and news we do not run, and lets you
				sign in with GitHub or Google. Those are covered by their own terms and
				policies, and we are not responsible for them.
			</P>
		),
	},
	{
		id: "ip",
		title: "Our rights and feedback",
		body: (
			<>
				<P>
					The service, its design, code, the Update Night name and logo belong
					to us. The <LegalLink href="/brand">brand kit</LegalLink> says how you
					may use the name and logo. Other names and logos in the catalog belong
					to their owners.
				</P>
				<P>
					If you send us ideas or feedback, we may use them without owing you
					anything.
				</P>
			</>
		),
	},
	{
		id: "termination",
		title: "Ending your use",
		body: (
			<>
				<P>
					You can stop using the service at any time. To delete your account,
					email <MailLink /> from the address on the account, and we delete it
					as set out in the{" "}
					<LegalLink href={`${PRIVACY_PATH}#delete`}>Privacy Policy</LegalLink>.
					A paid plan is not refunded when you delete an account, except as set
					out in section 7.
				</P>
				<P>
					We may suspend or close your account, with notice where we can, if you
					break these terms, if the law requires it, or if your use puts other
					users or the service at risk. If we close the service as a whole, we
					tell you first and refund the unused part of any paid period.
				</P>
			</>
		),
	},
	{
		id: "changes",
		title: "Changes to these terms",
		body: (
			<P>
				We may change these terms. We change the date at the top when we do, and
				for a change that matters we tell you by email or on the site at least
				14 days before it applies. If you keep using the service after that, the
				new terms apply. If you do not agree, stop using the service and you can
				cancel a paid plan.
			</P>
		),
	},
	{
		id: "disclaimers",
		title: "Disclaimers",
		body: (
			<>
				<P>We work to keep the service running and correct, but:</P>
				<Caps>
					To the extent the law allows, the service, the catalog, the news and
					all AI answers are provided "as is" and "as available", without
					warranties of any kind, express or implied, including warranties of
					merchantability, fitness for a particular purpose, accuracy and
					non-infringement. We do not promise the service will be uninterrupted,
					secure or free of errors.
				</Caps>
				<P>
					Nothing here excludes a warranty or a consumer right that the law does
					not let us exclude.
				</P>
			</>
		),
	},
	{
		id: "liability",
		title: "Limitation of liability",
		body: (
			<>
				<Caps>To the extent the law allows:</Caps>
				<List
					items={[
						<Caps key="indirect">
							We are not liable for indirect, incidental, special or
							consequential damages, or for lost profits, revenue, data or
							goodwill, even if we were told they might happen.
						</Caps>,
						<Caps key="cap">
							Our total liability for all claims about the service is limited to
							the greater of the amount you paid us in the 12 months before the
							claim and US$100.
						</Caps>,
					]}
				/>
				<P>
					These limits do not apply to liability for fraud, for death or
					personal injury caused by negligence, or to anything else the law does
					not let us limit.
				</P>
			</>
		),
	},
	{
		id: "indemnity",
		title: "Indemnity",
		body: (
			<P>
				If someone makes a claim against us because of your content or because
				you broke these terms or the law, you agree to cover our reasonable
				costs of that claim, including legal fees.
			</P>
		),
	},
	{
		id: "law",
		title: "Governing law",
		body: (
			<P>
				These terms are governed by the laws of Singapore. The courts of
				Singapore have exclusive jurisdiction over any dispute about them or the
				service, unless the consumer law where you live gives you the right to
				bring a claim in your own courts. Before going to court, please email us
				so we can try to solve the problem.
			</P>
		),
	},
	{
		id: "general",
		title: "General",
		body: (
			<List
				items={[
					"These terms and the Privacy Policy are the whole agreement between you and us about the service.",
					"If a court finds part of these terms invalid, the rest still applies.",
					"If we do not enforce a term right away, we can still enforce it later.",
					"You may not transfer these terms to someone else. We may transfer them if the service moves to another company, and we tell you if that happens.",
				]}
			/>
		),
	},
	{
		id: "contact",
		title: "Contact",
		body: (
			<List
				items={[
					<>
						Questions about these terms: <MailLink />
					</>,
					<>
						Privacy questions and requests: <MailLink />
					</>,
					<>
						Post: {OPERATOR}, {OPERATOR_ADDRESS}
					</>,
				]}
			/>
		),
	},
];
