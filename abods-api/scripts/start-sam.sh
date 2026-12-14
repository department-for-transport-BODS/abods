#!/bin/bash
set -euo pipefail

DB_PASSWORD="$(node --env-file=.env -e '
  if (!process.env.DB_PASSWORD) {
    console.error("DB_PASSWORD is missing from abods-api/.env; run mise r setup.");
    process.exit(1);
  }
  process.stdout.write(process.env.DB_PASSWORD);
')"
export DB_PASSWORD

for name in \
  QUICKSIGHT_ADMIN_DASHBOARD_ID \
  QUICKSIGHT_LTA_DASHBOARD_ID \
  QUICKSIGHT_OPERATOR_DASHBOARD_ID \
  QUICKSIGHT_SUPER_ADMIN_DASHBOARD_ID; do
  value="$(node --env-file=.env -e 'process.stdout.write(process.env[process.argv[1]] ?? "")' "$name")"
  if [[ -n "$value" ]]; then
    export "$name=$value"
  else
    echo "Warning: $name is not configured; data monitoring may be unavailable." >&2
  fi
done

# Keep Flask from overriding SAM's container settings with host .env values.
export FLASK_SKIP_DOTENV=1
exec sam local start-api --port 3000 "$@"
