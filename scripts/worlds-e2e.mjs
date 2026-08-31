#!/usr/bin/env node
// Native DAU Worlds e2e: catalogue + investigation loop (probe → freeze → commit).
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = 8080;
const BASE = `http://127.0.0.1:${PORT}/`;
function fail(m) { console.error(`✖ ${m}`); process.exit(1); }
async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  fail(`server not ready: ${url}`);
}

const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const cwd = fileURLToPath(new URL("..", import.meta.url));
const vite = spawn(NPM, ["run", "dev"], { cwd, stdio: "ignore", detached: true, shell: process.platform === "win32" });

try {
  await waitForServer(BASE);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e?.message || e)));

  await page.goto(`${BASE}worlds`, { waitUntil: "domcontentloaded" });
  await page.getByText("Investigate a system").first().waitFor({ timeout: 20_000 });
  console.log("✔ catalogue rendered");

  const domainSelect = page.locator('select[name="domain"]');
  const templateSelect = page.locator('select[name="template"]');
  await domainSelect.waitFor({ timeout: 10_000 });
  const optionValues = async (loc) => loc.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
  const cpuTemplates = await optionValues(templateSelect);
  if (cpuTemplates.includes("path-diagnosis")) fail("cpu-memory launcher offered path-diagnosis");
  if (!cpuTemplates.includes("regression-diagnosis")) fail("cpu-memory launcher missing regression-diagnosis");
  await domainSelect.selectOption("networking");
  const netTemplates = await optionValues(templateSelect);
  if (netTemplates.includes("regression-diagnosis")) fail("networking launcher offered regression-diagnosis");
  if (!netTemplates.includes("path-diagnosis")) fail("networking launcher missing path-diagnosis");
  console.log("✔ launcher offers only valid domain/template pairs");

  const play = `${BASE}worlds/play?domain=cpu-memory&template=regression-diagnosis&seed=first-world&band=3`;
  await page.goto(play, { waitUntil: "domcontentloaded" });
  await page.locator("#actions").waitFor({ timeout: 20_000 });
  console.log("✔ seeded world rendered from URL coordinates");

  const buttons = page.locator("#actions button");
  const n = Math.min(3, await buttons.count());
  for (let i = 0; i < n; i++) {
    await buttons.nth(i).click();
    await page.waitForTimeout(50);
  }
  const obsCount = await page.locator("#log .obs").count();
  if (obsCount !== n) fail(`expected ${n} observations in log, got ${obsCount}`);
  console.log(`✔ probing recorded ${obsCount} observations`);

  await buttons.nth(0).click();
  const obsAfterReprobe = await page.locator("#log .obs").count();
  if (obsAfterReprobe !== n) fail("re-probe should replace, not duplicate");
  console.log("✔ re-probe replaces earlier reading");

  await page.locator("#hypotheses .hypothesis").first().click();
  const commitDisabled = await page.locator("#commit").isDisabled();
  if (commitDisabled) fail("commit should be enabled after freezing a hypothesis");
  await page.locator("#commit").click();
  await page.locator(".result-json").waitFor({ timeout: 8_000 });
  const resultJson = await page.locator(".result-json").textContent();
  const parsed = JSON.parse(resultJson);
  if (parsed.labId !== "native-worlds") fail("result labId should be native-worlds");
  if ("mastery" in parsed) fail("result must not assign mastery");
  console.log("✔ committed; practice evidence is valid JSON without mastery");

  const netPlay = `${BASE}worlds/play?domain=networking&template=path-diagnosis&seed=ops-morning-01&band=2`;
  await page.goto(netPlay, { waitUntil: "domcontentloaded" });
  await page.locator("#actions").waitFor({ timeout: 20_000 });
  console.log("✔ networking seeded world rendered from URL coordinates");
  const netButtons = page.locator("#actions button");
  const netN = Math.min(3, await netButtons.count());
  for (let i = 0; i < netN; i++) {
    await netButtons.nth(i).click();
    await page.waitForTimeout(50);
  }
  const netObs = await page.locator("#log .obs").count();
  if (netObs !== netN) fail(`networking: expected ${netN} observations, got ${netObs}`);
  await page.locator("#hypotheses .hypothesis").first().click();
  await page.locator("#commit").click();
  await page.locator(".result-json").waitFor({ timeout: 8_000 });
  const netJson = JSON.parse(await page.locator(".result-json").textContent());
  if (netJson.labId !== "native-worlds") fail("networking result labId should be native-worlds");
  if ("mastery" in netJson) fail("networking result must not assign mastery");
  console.log("✔ networking freeze→commit records observational evidence only");

  if (errors.length) fail(`page errors: ${errors.join("; ")}`);
  console.log("✔ no page errors");
  await browser.close();
  console.log("\nnative worlds e2e passed");
} finally {
  try { process.kill(-vite.pid); } catch {}
}
