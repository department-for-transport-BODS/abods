#!/bin/bash
set -euo pipefail

template=template.yaml
if [[ -f .aws-sam/build/template.yaml ]]; then
  template=.aws-sam/build/template.yaml
fi

env_json="$(node ./scripts/sam-env.mjs "$template")"

# Keep Flask from overriding SAM's container settings with host .env values.
export FLASK_SKIP_DOTENV=1
# SAM looks for samconfig.yaml relative to the selected template.
printf '%s\n' "$env_json" |
  sam local start-api --config-file "$PWD/samconfig.yaml" --port 3000 "$@" \
    --template "$template" --env-vars /dev/stdin
