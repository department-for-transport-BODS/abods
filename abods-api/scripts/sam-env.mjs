import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { isMap, parseDocument } from "yaml";

const serviceMonitoring = [
  "SUPPORT_USER_EMAIL_DOMAINS",
  "DATADOG_SERVICE_MONITORING_DASHBOARD_SECRET_ARN",
];
const quickSightDashboardIds = [
  "QUICKSIGHT_ADMIN_DASHBOARD_ID",
  "QUICKSIGHT_LTA_DASHBOARD_ID",
  "QUICKSIGHT_OPERATOR_DASHBOARD_ID",
  "QUICKSIGHT_SUPER_ADMIN_DASHBOARD_ID",
];
const allowed = [
  "DB_PASSWORD",
  "DB_HOST",
  "DB_PORT",
  "DB_USER",
  "DB_NAME",
  "CORS_ORIGIN",
  "ABODS_FLAG_ServiceMonitoring",
  "M2M_API_SECRET_NAME",
  "QUICKSIGHT_ASSUME_ROLE_ARN",
  "QUICKSIGHT_AWS_ACCOUNT_ID",
  "QUICKSIGHT_ALLOW_USER_ACCESS_COUNT",
  ...serviceMonitoring,
  ...quickSightDashboardIds,
];

const functionId = "GraphQlFunction";
const templatePath = process.argv[2];
const template = parseDocument(readFileSync(templatePath, "utf8"));
const declared = template.getIn([
  "Resources",
  functionId,
  "Properties",
  "Environment",
  "Variables",
]);
if (template.errors.length || !isMap(declared)) {
  console.error(`Cannot read ${functionId} environment from ${templatePath}.`);
  process.exit(1);
}

const undeclared = allowed.filter((key) => !declared.has(key));
if (undeclared.length) {
  console.error(
    `${functionId} is missing declarations in ${templatePath}: ${undeclared.join(", ")}`,
  );
  process.exit(1);
}

const dotenv = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
// Written by setup for host tooling, or fixed by the SAM template/runtime.
const hostOnly = ["DATABASE_URL", "PROJECT_ENV", "AWS_REGION", "TZ"];
const ignored = Object.keys(dotenv).filter(
  (key) => !allowed.includes(key) && !hostOnly.includes(key),
);
if (ignored.length) {
  console.warn(
    `Not forwarding .env settings to SAM (add them to scripts/sam-env.mjs and template.yaml if the API needs them): ${ignored.join(", ")}`,
  );
}

const variables = {};
for (const key of allowed) {
  const value = process.env[key] ?? dotenv[key];
  if (value) variables[key] = value;
}

variables.DATADOG_SERVICE_MONITORING_DASHBOARD_SECRET_ARN ??=
  "abods/sandbox/datadog/service_monitoring_dashboard";

if (!variables.DB_PASSWORD) {
  console.error(
    "DB_PASSWORD is required; run mise r setup or set it in the shell.",
  );
  process.exit(1);
}

if (["localhost", "127.0.0.1", "::1"].includes(variables.DB_HOST)) {
  variables.DB_HOST = "host.docker.internal";
}

for (const [feature, keys] of [
  ["Service Monitoring", serviceMonitoring],
  ["Data Monitoring", quickSightDashboardIds],
]) {
  const missing = keys.filter((key) => !variables[key]);
  if (missing.length) {
    console.warn(
      `${feature} may be unavailable; missing: ${missing.join(", ")}`,
    );
  }
}

console.log(JSON.stringify({ [functionId]: variables }));
