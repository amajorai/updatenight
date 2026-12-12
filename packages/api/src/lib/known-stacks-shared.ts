import type { KnownStackDefinition } from "./known-stacks-data.ts";

/**
 * Known stacks taken from the two stack sharing sites Update Night follows:
 * aistack.to, where builders list the AI tools they pay for and use, and
 * StackShare, where companies list their engineering stack. Every tool is one
 * the stack's page lists (or its writeup names); the company stacks keep a
 * selection of StackShare's longer lists. Read on 12 Dec 2026.
 */

/** Builders' own AI stacks from aistack.to. */
export const AISTACK_STACKS: readonly KnownStackDefinition[] = [
	{
		id: "knownorcdev8",
		title: "OrcDev's AI stack",
		description:
			"The tools OrcDev lists on aistack.to: Claude on the Max 20× plan, ChatGPT, Cursor, Vercel and Obsidian, plus Claude Code and OpenAI models wired into an OpenClaw workspace with agents for coding, email and content ideas.",
		person: {
			name: "OrcDev",
			role: "Creator of 8bitcn, an 8-bit take on shadcn/ui",
			url: "https://www.youtube.com/@orcdev",
		},
		sources: [
			{
				label: "aistack.to: OrcDev's stack",
				url: "https://aistack.to/stacks/orcdev-u9ckco",
			},
		],
		tools: [
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Cursor",
				url: "https://cursor.com",
				entry: { kind: "tool", slug: "cursor" },
			},
			{
				name: "Vercel",
				url: "https://vercel.com",
			},
			{
				name: "Obsidian",
				url: "https://obsidian.md",
			},
			{
				name: "OpenClaw",
				url: "https://openclaw.ai",
				entry: { kind: "tool", slug: "openclaw" },
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownalperor",
		title: "Alper Ortac's coding stack",
		description:
			"The stack of the builder of aistack.to: Ghostex as the one entry point to Claude Code and Codex, Antigravity to try Google's models, Claude, ChatGPT and Google AI plans, and Notion, Perplexity, PostHog and OpenRouter.",
		person: {
			name: "Alper Ortac",
			role: "Builder of aistack.to",
			url: "https://x.com/alperortac",
		},
		sources: [
			{
				label: "aistack.to: Alper's coding stack",
				url: "https://aistack.to/stacks/alpers-coding-stack-unw0sl",
			},
		],
		tools: [
			{
				name: "Ghostex",
				url: "https://ghostex.dev",
				entry: { kind: "tool", slug: "ghostex" },
			},
			{
				name: "Claude Code",
				url: "https://www.anthropic.com/claude-code",
				entry: { kind: "tool", slug: "claude-code-kb8wfi" },
			},
			{
				name: "Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Antigravity",
				url: "https://antigravity.google",
			},
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Google AI",
				url: "https://ai.google.dev",
			},
			{
				name: "Notion",
				url: "https://www.notion.so",
				entry: { kind: "tool", slug: "notion" },
			},
			{
				name: "Perplexity",
				url: "https://www.perplexity.ai",
			},
			{
				name: "PostHog",
				url: "https://posthog.com",
				entry: { kind: "tool", slug: "posthog" },
			},
			{
				name: "OpenRouter",
				url: "https://openrouter.ai",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownshadowa",
		title: "ShadowArcanist's lean AI stack",
		description:
			"A budget stack from aistack.to: Jean for coding with Codex and Claude models, Zed as the editor, Coolify for deploys, Handy for speech to text, Grok for news, ChatGPT for quick questions, Figma for thumbnails and docs visuals, and OpenCode.",
		person: {
			name: "ShadowArcanist",
			role: "Developer who makes YouTube tutorials and docs",
			url: "https://github.com/ShadowArcanist",
		},
		sources: [
			{
				label: "aistack.to: ShadowArcanist's stack",
				url: "https://aistack.to/stacks/shadowarcanist-7h15je",
			},
		],
		tools: [
			{
				name: "Jean",
				url: "https://jean.build",
				entry: { kind: "tool", slug: "jean" },
			},
			{
				name: "Codex",
				url: "https://openai.com/codex/",
			},
			{
				name: "Claude",
				url: "https://claude.ai",
			},
			{
				name: "Zed",
				url: "https://zed.dev",
				entry: { kind: "tool", slug: "zed" },
			},
			{
				name: "Coolify",
				url: "https://coolify.io",
				entry: { kind: "tool", slug: "coolify-cli" },
			},
			{
				name: "Handy",
				url: "https://handy.computer",
				entry: { kind: "tool", slug: "handy" },
			},
			{
				name: "Grok",
				url: "https://grok.com",
				entry: { kind: "tool", slug: "grok" },
			},
			{
				name: "ChatGPT",
				url: "https://chatgpt.com",
			},
			{
				name: "Figma",
				url: "https://www.figma.com",
			},
			{
				name: "OpenCode",
				url: "https://opencode.ai",
				entry: { kind: "tool", slug: "opencode-qjlq0q" },
			},
		],
		checkedAt: "2026-12-12",
	},
];

/** Well-known companies' engineering stacks from StackShare. */
export const STACKSHARE_STACKS: readonly KnownStackDefinition[] = [
	{
		id: "knownuberapp",
		title: "Uber's engineering stack",
		description:
			"A selection of the tools StackShare lists for Uber: Python, Go, Java, Node.js, React, MySQL, PostgreSQL, Redis, Cassandra, Kafka, Apache Spark, Jaeger, Prometheus, Grafana and Terraform.",
		person: {
			name: "Uber",
			role: "Ride hailing and delivery, stack as listed on StackShare",
			url: "https://www.uber.com",
		},
		sources: [
			{
				label: "StackShare: Uber's tech stack",
				url: "https://stackshare.io/uber-technologies/uber",
			},
		],
		tools: [
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "Go",
				url: "https://go.dev",
			},
			{
				name: "Java",
				url: "https://www.java.com",
			},
			{
				name: "Node.js",
				url: "https://nodejs.org",
				entry: { kind: "tool", slug: "node-js" },
			},
			{
				name: "React",
				url: "https://react.dev",
				entry: { kind: "tool", slug: "react" },
			},
			{
				name: "MySQL",
				url: "https://www.mysql.com",
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Cassandra",
				url: "https://cassandra.apache.org",
			},
			{
				name: "Kafka",
				url: "https://kafka.apache.org",
			},
			{
				name: "Apache Spark",
				url: "https://spark.apache.org",
			},
			{
				name: "Jaeger",
				url: "https://www.jaegertracing.io",
			},
			{
				name: "Prometheus",
				url: "https://prometheus.io",
			},
			{
				name: "Grafana",
				url: "https://grafana.com",
			},
			{
				name: "Terraform",
				url: "https://www.terraform.io",
				entry: { kind: "tool", slug: "terraform" },
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownairbnbs",
		title: "Airbnb's engineering stack",
		description:
			"A selection of the tools StackShare lists for Airbnb: Ruby, Rails, Java, React, MySQL, Redis, Amazon EC2, Amazon S3, Airflow, Superset, Presto, Datadog, Jest, Webpack and Lottie.",
		person: {
			name: "Airbnb",
			role: "Travel marketplace, stack as listed on StackShare",
			url: "https://www.airbnb.com",
		},
		sources: [
			{
				label: "StackShare: Airbnb's tech stack",
				url: "https://stackshare.io/airbnb/airbnb",
			},
		],
		tools: [
			{
				name: "Ruby",
				url: "https://www.ruby-lang.org",
			},
			{
				name: "Rails",
				url: "https://rubyonrails.org",
			},
			{
				name: "Java",
				url: "https://www.java.com",
			},
			{
				name: "React",
				url: "https://react.dev",
				entry: { kind: "tool", slug: "react" },
			},
			{
				name: "MySQL",
				url: "https://www.mysql.com",
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Amazon EC2",
				url: "https://aws.amazon.com/ec2/",
			},
			{
				name: "Amazon S3",
				url: "https://aws.amazon.com/s3/",
			},
			{
				name: "Airflow",
				url: "https://airflow.apache.org",
			},
			{
				name: "Superset",
				url: "https://superset.apache.org",
				entry: { kind: "tool", slug: "apache-superset" },
			},
			{
				name: "Presto",
				url: "https://prestodb.io",
			},
			{
				name: "Datadog",
				url: "https://www.datadoghq.com",
			},
			{
				name: "Jest",
				url: "https://jestjs.io",
				entry: { kind: "tool", slug: "jest" },
			},
			{
				name: "Webpack",
				url: "https://webpack.js.org",
			},
			{
				name: "Lottie",
				url: "https://airbnb.io/lottie/",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownnetflix",
		title: "Netflix's engineering stack",
		description:
			"A selection of the tools StackShare lists for Netflix: Java, Python, Node.js, Flask, React, Cassandra, MySQL, PostgreSQL, Amazon EC2, Amazon S3, Amazon DynamoDB, Presto, Jenkins, Gradle and Falcor.",
		person: {
			name: "Netflix",
			role: "Streaming service, stack as listed on StackShare",
			url: "https://www.netflix.com",
		},
		sources: [
			{
				label: "StackShare: Netflix's tech stack",
				url: "https://stackshare.io/netflix/netflix",
			},
		],
		tools: [
			{
				name: "Java",
				url: "https://www.java.com",
			},
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "Node.js",
				url: "https://nodejs.org",
				entry: { kind: "tool", slug: "node-js" },
			},
			{
				name: "Flask",
				url: "https://flask.palletsprojects.com",
			},
			{
				name: "React",
				url: "https://react.dev",
				entry: { kind: "tool", slug: "react" },
			},
			{
				name: "Cassandra",
				url: "https://cassandra.apache.org",
			},
			{
				name: "MySQL",
				url: "https://www.mysql.com",
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{
				name: "Amazon EC2",
				url: "https://aws.amazon.com/ec2/",
			},
			{
				name: "Amazon S3",
				url: "https://aws.amazon.com/s3/",
			},
			{
				name: "Amazon DynamoDB",
				url: "https://aws.amazon.com/dynamodb/",
			},
			{
				name: "Presto",
				url: "https://prestodb.io",
			},
			{
				name: "Jenkins",
				url: "https://www.jenkins.io",
			},
			{
				name: "Gradle",
				url: "https://gradle.org",
			},
			{
				name: "Falcor",
				url: "https://netflix.github.io/falcor/",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownspotify",
		title: "Spotify's engineering stack",
		description:
			"A selection of the tools StackShare lists for Spotify: Python, Java, PostgreSQL, Cassandra, Docker, Google BigQuery, Google Cloud Bigtable, Kafka, Apache Storm, Hadoop, NGINX, Bootstrap and Datadog.",
		person: {
			name: "Spotify",
			role: "Music streaming, stack as listed on StackShare",
			url: "https://www.spotify.com",
		},
		sources: [
			{
				label: "StackShare: Spotify's tech stack",
				url: "https://stackshare.io/spotify/spotify",
			},
		],
		tools: [
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "Java",
				url: "https://www.java.com",
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{
				name: "Cassandra",
				url: "https://cassandra.apache.org",
			},
			{
				name: "Docker",
				url: "https://www.docker.com",
			},
			{
				name: "Google BigQuery",
				url: "https://cloud.google.com/bigquery",
			},
			{
				name: "Google Cloud Bigtable",
				url: "https://cloud.google.com/bigtable",
			},
			{
				name: "Kafka",
				url: "https://kafka.apache.org",
			},
			{
				name: "Apache Storm",
				url: "https://storm.apache.org",
			},
			{
				name: "Hadoop",
				url: "https://hadoop.apache.org",
			},
			{
				name: "NGINX",
				url: "https://nginx.org",
				entry: { kind: "tool", slug: "nginx" },
			},
			{
				name: "Bootstrap",
				url: "https://getbootstrap.com",
				entry: { kind: "component-library", slug: "bootstrap" },
			},
			{
				name: "Datadog",
				url: "https://www.datadoghq.com",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownshopify",
		title: "Shopify's engineering stack",
		description:
			"A selection of the tools StackShare lists for Shopify: Ruby, Rails, React Native, GraphQL, Go, Python, MySQL, Redis, Memcached, Kubernetes, Kafka, Elasticsearch, Buildkite, Datadog and dbt.",
		person: {
			name: "Shopify",
			role: "Commerce platform, stack as listed on StackShare",
			url: "https://www.shopify.com",
		},
		sources: [
			{
				label: "StackShare: Shopify's tech stack",
				url: "https://stackshare.io/shopify/shopify",
			},
		],
		tools: [
			{
				name: "Ruby",
				url: "https://www.ruby-lang.org",
			},
			{
				name: "Rails",
				url: "https://rubyonrails.org",
			},
			{
				name: "React Native",
				url: "https://reactnative.dev",
			},
			{
				name: "GraphQL",
				url: "https://graphql.org",
			},
			{
				name: "Go",
				url: "https://go.dev",
			},
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "MySQL",
				url: "https://www.mysql.com",
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Memcached",
				url: "https://memcached.org",
			},
			{
				name: "Kubernetes",
				url: "https://kubernetes.io",
			},
			{
				name: "Kafka",
				url: "https://kafka.apache.org",
			},
			{
				name: "Elasticsearch",
				url: "https://www.elastic.co/elasticsearch",
				entry: { kind: "tool", slug: "elasticsearch" },
			},
			{
				name: "Buildkite",
				url: "https://buildkite.com",
			},
			{
				name: "Datadog",
				url: "https://www.datadoghq.com",
			},
			{
				name: "dbt",
				url: "https://www.getdbt.com",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knowninstagr",
		title: "Instagram's engineering stack",
		description:
			"A selection of the tools StackShare lists for Instagram: Python, Django, PostgreSQL, Redis, Cassandra, Memcached, NGINX, Gunicorn, React Native, GraphQL, Redux, Jest, Babel, Flow and Sentry.",
		person: {
			name: "Instagram",
			role: "Photo and video app, stack as listed on StackShare",
			url: "https://www.instagram.com",
		},
		sources: [
			{
				label: "StackShare: Instagram's tech stack",
				url: "https://stackshare.io/instagram/instagram",
			},
		],
		tools: [
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "Django",
				url: "https://www.djangoproject.com",
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Cassandra",
				url: "https://cassandra.apache.org",
			},
			{
				name: "Memcached",
				url: "https://memcached.org",
			},
			{
				name: "NGINX",
				url: "https://nginx.org",
				entry: { kind: "tool", slug: "nginx" },
			},
			{
				name: "Gunicorn",
				url: "https://gunicorn.org",
			},
			{
				name: "React Native",
				url: "https://reactnative.dev",
			},
			{
				name: "GraphQL",
				url: "https://graphql.org",
			},
			{
				name: "Redux",
				url: "https://redux.js.org",
				entry: { kind: "tool", slug: "redux" },
			},
			{
				name: "Jest",
				url: "https://jestjs.io",
				entry: { kind: "tool", slug: "jest" },
			},
			{
				name: "Babel",
				url: "https://babeljs.io",
			},
			{
				name: "Flow",
				url: "https://flow.org",
			},
			{
				name: "Sentry",
				url: "https://sentry.io",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownslackhq",
		title: "Slack's engineering stack",
		description:
			"A selection of the tools StackShare lists for Slack: PHP, Hack, TypeScript, React, Electron, Kotlin, Swift, Go, MySQL, Vitess, Redis, Kafka, Kubernetes, Terraform and Prometheus.",
		person: {
			name: "Slack",
			role: "Team chat, stack as listed on StackShare",
			url: "https://slack.com",
		},
		sources: [
			{
				label: "StackShare: Slack's tech stack",
				url: "https://stackshare.io/slack/slack",
			},
		],
		tools: [
			{
				name: "PHP",
				url: "https://www.php.net",
			},
			{
				name: "Hack",
				url: "https://hacklang.org",
			},
			{
				name: "TypeScript",
				url: "https://www.typescriptlang.org",
			},
			{
				name: "React",
				url: "https://react.dev",
				entry: { kind: "tool", slug: "react" },
			},
			{
				name: "Electron",
				url: "https://www.electronjs.org",
			},
			{
				name: "Kotlin",
				url: "https://kotlinlang.org",
			},
			{
				name: "Swift",
				url: "https://www.swift.org",
			},
			{
				name: "Go",
				url: "https://go.dev",
			},
			{
				name: "MySQL",
				url: "https://www.mysql.com",
			},
			{
				name: "Vitess",
				url: "https://vitess.io",
				entry: { kind: "tool", slug: "vitess" },
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Kafka",
				url: "https://kafka.apache.org",
			},
			{
				name: "Kubernetes",
				url: "https://kubernetes.io",
			},
			{
				name: "Terraform",
				url: "https://www.terraform.io",
				entry: { kind: "tool", slug: "terraform" },
			},
			{
				name: "Prometheus",
				url: "https://prometheus.io",
			},
		],
		checkedAt: "2026-12-12",
	},
	{
		id: "knownreddit1",
		title: "Reddit's engineering stack",
		description:
			"A selection of the tools StackShare lists for Reddit: Python, Flask, Node.js, React, PostgreSQL, Redis, Cassandra, Memcached, RabbitMQ, Fastly, Amazon EC2, Amazon S3, HAProxy and Sentry.",
		person: {
			name: "Reddit",
			role: "Online communities, stack as listed on StackShare",
			url: "https://www.reddit.com",
		},
		sources: [
			{
				label: "StackShare: Reddit's tech stack",
				url: "https://stackshare.io/reddit/reddit",
			},
		],
		tools: [
			{
				name: "Python",
				url: "https://www.python.org",
			},
			{
				name: "Flask",
				url: "https://flask.palletsprojects.com",
			},
			{
				name: "Node.js",
				url: "https://nodejs.org",
				entry: { kind: "tool", slug: "node-js" },
			},
			{
				name: "React",
				url: "https://react.dev",
				entry: { kind: "tool", slug: "react" },
			},
			{
				name: "PostgreSQL",
				url: "https://www.postgresql.org",
				entry: { kind: "tool", slug: "postgres" },
			},
			{
				name: "Redis",
				url: "https://redis.io",
			},
			{
				name: "Cassandra",
				url: "https://cassandra.apache.org",
			},
			{
				name: "Memcached",
				url: "https://memcached.org",
			},
			{
				name: "RabbitMQ",
				url: "https://www.rabbitmq.com",
			},
			{
				name: "Fastly",
				url: "https://www.fastly.com",
			},
			{
				name: "Amazon EC2",
				url: "https://aws.amazon.com/ec2/",
			},
			{
				name: "Amazon S3",
				url: "https://aws.amazon.com/s3/",
			},
			{
				name: "HAProxy",
				url: "https://www.haproxy.org",
			},
			{
				name: "Sentry",
				url: "https://sentry.io",
			},
		],
		checkedAt: "2026-12-12",
	},
];
