import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(__dirname, "../../scripts/sam-env.mjs");
const template = join(__dirname, "../../template.yaml");
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "abods-sam-test-"));
});

afterEach(() => {
  rmSync(cwd, { recursive: true });
});

function run(env: NodeJS.ProcessEnv = {}, templatePath = template) {
  const result = spawnSync(process.execPath, [script, templatePath], {
    cwd,
    env,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

test("forwards the API allowlist with shell precedence and a Docker-reachable DB host", () => {
  writeFileSync(
    join(cwd, ".env"),
    `DB_PASSWORD='example # password'
DB_HOST=localhost
SUPPORT_USER_EMAIL_DOMAINS=example.com
DATADOG_SERVICE_MONITORING_DASHBOARD_SECRET_ARN=local-secret
QUICKSIGHT_ADMIN_DASHBOARD_ID=local-dashboard
DATABASE_URL=host-only
PROJECT_ENV=sandbox
UNUSED_SETTING=secret-value
`,
  );
  const result = run({ QUICKSIGHT_ADMIN_DASHBOARD_ID: "shell-dashboard" });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    GraphQlFunction: {
      DB_PASSWORD: "example # password",
      DB_HOST: "host.docker.internal",
      SUPPORT_USER_EMAIL_DOMAINS: "example.com",
      DATADOG_SERVICE_MONITORING_DASHBOARD_SECRET_ARN: "local-secret",
      QUICKSIGHT_ADMIN_DASHBOARD_ID: "shell-dashboard",
    },
  });
  expect(result.stderr).toMatch(/Data Monitoring may be unavailable/);
  expect(result.stderr).not.toMatch(/Service Monitoring may be unavailable/);
  expect(result.stderr).toMatch(
    /Not forwarding .env settings.*: UNUSED_SETTING$/m,
  );
  expect(result.stderr).not.toMatch(/secret-value|DATABASE_URL/);
});

test("fails before starting SAM when the DB password is missing", () => {
  const result = run();
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/DB_PASSWORD is required/);
  expect(result.stdout).toBe("");
});

test("uses the sandbox dashboard secret by default", () => {
  const result = run({ DB_PASSWORD: "example-password" });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    GraphQlFunction: {
      DATADOG_SERVICE_MONITORING_DASHBOARD_SECRET_ARN:
        "abods/sandbox/datadog/service_monitoring_dashboard",
    },
  });
  expect(result.stderr).toMatch(
    /Service Monitoring may be unavailable; missing: SUPPORT_USER_EMAIL_DOMAINS/,
  );
});

test("fails if the SAM template no longer declares a forwarded variable", () => {
  const mismatchedTemplate = join(cwd, "template.yaml");
  writeFileSync(
    mismatchedTemplate,
    readFileSync(template, "utf8").replace("DB_HOST:", "RENAMED_DB_HOST:"),
  );
  const result = run({ DB_PASSWORD: "example-password" }, mismatchedTemplate);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/missing declarations.*DB_HOST/);
  expect(result.stdout).toBe("");
});
