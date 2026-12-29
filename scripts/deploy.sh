#!/bin/bash
# DO NOT USE FOR A NORMAL RELEASE: "deploy" builds the images on the production
# host, and such a build took the site down on 23 Dec 2026. GitHub Actions
# builds the images now and the host only pulls them: docs/ops/deploys.md
#
# Asks Dokploy to rebuild and deploy Update Night, for a day on which GitHub
# Actions or its registry is not there. Needs BUILD_ON_HOST=1 to go on.
#
# usage: bash scripts/deploy.sh [server|web|both] [deploy|start]
#   deploy  rebuild from the branch set in Dokploy, then roll out (default)
#   start   start the existing image again, no rebuild
#
# Needs these in the environment (never commit them, never pass them as
# arguments): DOKPLOY_URL, DOKPLOY_AUTH_TOKEN, CF_CLIENT_ID, CF_CLIENT_SECRET.
# Run `bun run verify` first: a build that fails its checks leaves the old
# version running, but it costs the host ten minutes.
set -u

target=${1:-both}
action=${2:-deploy}

if [ "$action" = deploy ] && [ "${BUILD_ON_HOST:-}" != 1 ]; then
  echo "deploy: this builds on the production host and can take the site down." >&2
  echo "deploy: see docs/ops/deploys.md, or set BUILD_ON_HOST=1 if you must." >&2
  exit 2
fi

SERVER_APP=LJSx9pfrSquskEFsKjBKd
WEB_APP=h_9e26mkhd_CLGLG_DJ9y

for name in DOKPLOY_URL DOKPLOY_AUTH_TOKEN CF_CLIENT_ID CF_CLIENT_SECRET; do
  if [ -z "${!name:-}" ]; then
    echo "deploy: $name is not set" >&2
    exit 2
  fi
done

case "$action" in
  deploy | start) ;;
  *) echo "deploy: unknown action \"$action\" (deploy or start)" >&2; exit 2 ;;
esac

case "$target" in
  server) apps="$SERVER_APP" ;;
  web) apps="$WEB_APP" ;;
  both) apps="$SERVER_APP $WEB_APP" ;; # the server first: the web build calls the API
  *) echo "deploy: unknown target \"$target\" (server, web or both)" >&2; exit 2 ;;
esac

for app in $apps; do
  if [ "$action" = deploy ]; then
    body="{\"0\":{\"json\":{\"applicationId\":\"$app\",\"titleLog\":\"scripts/deploy.sh\",\"descriptionLog\":\"$(git rev-parse --short HEAD 2>/dev/null)\"}}}"
  else
    body="{\"0\":{\"json\":{\"applicationId\":\"$app\"}}}"
  fi
  # The secrets go in through a header file on standard input, so they do not
  # show up in the process list.
  if ! printf 'x-api-key: %s\nCF-Access-Client-Id: %s\nCF-Access-Client-Secret: %s\n' \
    "$DOKPLOY_AUTH_TOKEN" "$CF_CLIENT_ID" "$CF_CLIENT_SECRET" |
    curl -sf -o /dev/null -X POST -H @- -H "Content-Type: application/json" \
      -d "$body" "$DOKPLOY_URL/api/trpc/application.$action?batch=1"; then
    echo "deploy: Dokploy refused \"$action\" for $app" >&2
    exit 1
  fi
  echo "deploy: $action requested for $app"
done
