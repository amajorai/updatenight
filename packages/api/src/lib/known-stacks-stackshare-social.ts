import type { KnownStackDefinition } from "./known-stacks-data.ts";

/** StackShare stacks of shopping, chat and social companies. */
export const SHOPPING_AND_SOCIAL_STACKS: readonly KnownStackDefinition[] = [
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
