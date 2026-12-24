import { execFileSync } from "node:child_process";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const failures = [];

async function filesUnder(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(target)));
    else if (/\.(?:ts|tsx)$/.test(entry.name)) files.push(target);
  }
  return files;
}

const appFiles = await filesUnder(path.join(root, "app"));
const rawGetterPattern =
  /import\s*{[\s\S]*?\b(?:getAllObservances|getMonthlyObservances|getObservancesForDate|searchObservances)\b[\s\S]*?}\s*from\s*["'][^"']*data\/observances["']/m;

for (const file of appFiles) {
  const source = await readFile(file, "utf8");
  const relative = path.relative(root, file);
  if (rawGetterPattern.test(source))
    failures.push(`${relative} imports an unfiltered observance getter`);
  if (
    /\b(?:church-sources|live-sources|expanded-church-sources)\b/.test(source)
  )
    failures.push(`${relative} imports a runtime acquisition adapter`);
  if (/live(?:=|\s*:\s*)["']?1\b/.test(source))
    failures.push(`${relative} enables live acquisition from a public request`);
  if (/__html\s*:\s*JSON\.stringify/.test(source))
    failures.push(
      `${relative} serializes JSON-LD without script-safe escaping`,
    );
}

for (const removed of [
  "lib/church-sources.ts",
  "lib/live-sources.ts",
  "lib/expanded-church-sources.ts",
]) {
  try {
    await access(path.join(root, removed));
    failures.push(`${removed} must remain absent from the public runtime`);
  } catch {
    // Expected: acquisition is implemented by scheduled scripts and workflows.
  }
}

const serializer = await readFile(
  path.join(root, "lib/structured-data.ts"),
  "utf8",
);
for (const escape of ["\\\\u0026", "\\\\u003c", "\\\\u003e"]) {
  if (!serializer.includes(escape))
    failures.push(`structured-data serializer is missing ${escape}`);
}

const stagingPublishWorkflow = await readFile(
  path.join(root, ".github/workflows/product-publish-staging.yml"),
  "utf8",
);
if (!stagingPublishWorkflow.includes("stagingWorkflowRunId: Number(process.env.GITHUB_RUN_ID)")) {
  failures.push("staging validation receipt no longer records its exact workflow run");
}
const portugalV2StagingWorkflow = await readFile(
  path.join(root, ".github/workflows/portugal-product-v2-staging.yml"),
  "utf8",
);
for (const [label, workflow] of [
  ["product release", stagingPublishWorkflow],
  ["Portugal v2", portugalV2StagingWorkflow],
]) {
  if (/wrangler\s+d1|CLOUDFLARE_(?:ACCOUNT_ID|API_TOKEN)|environment:\s*d1-staging/.test(workflow)) {
    failures.push(`${label} validation must not access remote D1 or its credentials`);
  }
  if (/\bpublish(?:-v2)?-to-staging:/.test(workflow)) {
    failures.push(`${label} validation retained an automatic remote staging publication job`);
  }
  if (!workflow.includes("node scripts/vault/archive-immutable-calendar-batch.mjs")) {
    failures.push(`${label} validation lost its durable Dropbox evidence archive`);
  }
}

// Source collection and source-backed builds are separate. A public PR cannot
// receive private source credentials, and source-backed reports stay in Dropbox.
const [snlStage, productBuild] = await Promise.all([
  readFile(path.join(root, ".github/workflows/portugal-snl-calendar.yml"), "utf8"),
  readFile(path.join(root, ".github/workflows/product-build.yml"), "utf8"),
]);
for (const [label, workflow] of [
  ["SNL staging", snlStage],
  ["baseline staging", stagingPublishWorkflow],
  ["Portugal v2 staging", portugalV2StagingWorkflow],
]) {
  if (workflow.includes("fetch-portugal-snl-agenda.mjs")) failures.push(`${label} performs source acquisition during build`);
  if (!workflow.includes("restore-archived-portugal-snl.mjs") || !workflow.includes("environment: dropbox-archive")) failures.push(`${label} lost pinned protected source replay`);
  if (workflow.includes("actions/upload-artifact") || workflow.includes("actions/download-artifact")) failures.push(`${label} transfers private source-derived evidence through public Github artifacts`);
}
for (const [label, workflow] of [["baseline", stagingPublishWorkflow], ["Portugal v2", portugalV2StagingWorkflow]]) {
  if (!workflow.includes("if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')")) failures.push(`${label} source-backed job is not explicitly restricted to trusted main`);
  if (!workflow.includes("node scripts/vault/archive-immutable-calendar-batch.mjs") || !workflow.includes("run-") || !workflow.includes("fileSha256") || !/^\s*node scripts\/vault\/archive-immutable-calendar-batch\.mjs .+ validation\.json\s*$/m.test(workflow)) failures.push(`${label} lost immutable per-run archive receipt`);
}
for (const [label, workflow] of [["SNL", snlStage], ["baseline", stagingPublishWorkflow], ["Portugal v2", portugalV2StagingWorkflow]]) {
  if (!workflow.includes("    concurrency:\n      group: santos-dropbox-private-writer\n      queue: max\n    environment: dropbox-archive") || !/^concurrency:\n  group: [^\n]+\n  queue: max$/m.test(workflow)) {
    failures.push(`${label} lost non-dropping private writer queue`);
  }
}
if (productBuild.includes("secrets.DROPBOX") || productBuild.includes("fetch-portugal-snl-agenda.mjs") || productBuild.includes("actions/upload-artifact")) failures.push("PR contract job accesses source credentials, acquisition or public source artifacts");
if (portugalV2StagingWorkflow.includes("workflow_run:")) failures.push("Portugal v2 staging has reintroduced redundant upstream-triggered builds");
if (snlStage.includes("'app/components/DayView.tsx'")) failures.push("Display-only edits reintroduced source-stage triggers");

const [productionReleaseWorkflow, productionApproval] = await Promise.all([
  readFile(path.join(root, ".github/workflows/product-release-production.yml"), "utf8"),
  readFile(path.join(root, "data/releases/roman-catholic-pt-2026.production.json"), "utf8").then(JSON.parse),
]);
if (!productionReleaseWorkflow.includes("PRODUCT_IMPORT_RUN_ID")) {
  failures.push("production release no longer pins the exact product import run");
}
const productionScopeFilters = productionReleaseWorkflow.match(/import_run_id='\$PRODUCT_IMPORT_RUN_ID'/g) ?? [];
if (productionScopeFilters.length < 11) {
  failures.push("production verification or visibility update is not fully scoped to the exact release import run");
}
if (!productionReleaseWorkflow.includes("approval.productImportRunId !== release.runId")) {
  failures.push("production release no longer cross-checks approval and artifact import-run identity");
}
if (productionApproval.expected?.calendarAssertions !== 365) {
  failures.push("production approval calendar assertion count differs from the source-bound release");
}

const interfaceCopy = await readFile(path.join(root, "lib/i18n.ts"), "utf8");
if (/\bliveData\b|Live source data|fuentes en vivo|fontes em tempo real|sources en direct/.test(interfaceCopy)) {
  failures.push("public interface copy still claims request-time live source data");
}

// Canonical route ownership must match the canonical URL. Historical localized
// aliases may remain, but they should be cheap redirects rather than a second
// implementation that can drift or create duplicate-content ambiguity.
const [calendarPage, legacyCalendarPage] = await Promise.all([
  readFile(path.join(root, "app/calendar/page.tsx"), "utf8"),
  readFile(path.join(root, "app/calendario/page.tsx"), "utf8"),
]);
for (const required of ["CalendarExplorer", "CalendarProductNav", "TraditionFeeds", 'canonical: "/calendar"']) {
  if (!calendarPage.includes(required)) {
    failures.push(`canonical /calendar route lost required implementation contract: ${required}`);
  }
}
if (calendarPage.includes('../calendario/page')) {
  failures.push("canonical /calendar route must not delegate implementation ownership to /calendario");
}
if (!legacyCalendarPage.includes("permanentRedirect") || !legacyCalendarPage.includes('"/calendar"')) {
  failures.push("legacy /calendario route must remain a permanent compatibility redirect to /calendar");
}
if (/CalendarExplorer|CalendarProductNav|TraditionFeeds|generateMetadata/.test(legacyCalendarPage)) {
  failures.push("legacy /calendario route must not retain a duplicate calendar implementation or metadata surface");
}
if (!legacyCalendarPage.includes("URLSearchParams") || !legacyCalendarPage.includes("Object.entries")) {
  failures.push("legacy /calendario redirect must preserve incoming query parameters");
}

// A calendar Observance is not automatically a standalone Person page. Both
// date surfaces must delegate public /saint URL eligibility to one reviewed
// biography gate, otherwise structured data can manufacture thin/false people.
const [entityLinks, dayPage, annualDatePage] = await Promise.all([
  readFile(path.join(root, "lib/public-entity-links.ts"), "utf8"),
  readFile(path.join(root, "app/day/[date]/page.tsx"), "utf8"),
  readFile(path.join(root, "app/date/[monthDay]/page.tsx"), "utf8"),
]);
if (!entityLinks.includes("getSaintBiographyRecord") || !entityLinks.includes("isSaintBiographyIndexable")) {
  failures.push("public saint profile link policy no longer requires a substantive indexable biography");
}
if (!entityLinks.includes('from "../data/saint-biography-registry"')) {
  failures.push("public saint profile links bypass the consolidated biography registry and can hide later reviewed editorial batches");
}
if (!entityLinks.includes("return null") || !entityLinks.includes("/saint/")) {
  failures.push("public saint profile link policy no longer fails closed for non-Person/thin observances");
}
for (const [label, source] of [["day", dayPage], ["annual date", annualDatePage]]) {
  if (!source.includes("publicSaintProfilePath(item.id, locale)")) {
    failures.push(`${label} structured data bypasses the shared Person profile link policy`);
  }
  if (/SITE_ORIGIN}\/saint\/\$\{encodeURIComponent\(item\.id\)}/.test(source)) {
    failures.push(`${label} structured data directly manufactures /saint URLs from observance ids`);
  }
  if (!source.includes("#observance-${encodeURIComponent(item.id)}")) {
    failures.push(`${label} structured data lost its non-Person observance fallback anchor`);
  }
}

try {
  execFileSync(process.execPath, ["scripts/discovery/test-reviewed-navigation-promotion.mjs"], {
    cwd: root,
    stdio: "inherit",
  });
} catch {
  failures.push("reviewed saint navigation promotion boundary failed");
}

try {
  execFileSync(process.execPath, ["scripts/test-editorial-guides.mjs"], {
    cwd: root,
    stdio: "inherit",
  });
} catch {
  failures.push("editorial guide publication boundary failed");
}

if (failures.length) {
  console.error(`Publication boundary failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}

console.log(
  `Publication boundary passed: ${appFiles.length} public modules use approved canonical routes/read models, script-safe JSON-LD and explicit Person/editorial promotion gates.`,
);
