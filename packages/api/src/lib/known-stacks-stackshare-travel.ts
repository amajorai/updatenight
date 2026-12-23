import type { KnownStackDefinition } from "./known-stacks-data.ts";

/** StackShare stacks of travel and streaming companies. */
export const TRAVEL_AND_STREAMING_STACKS: readonly KnownStackDefinition[] = [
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
];
