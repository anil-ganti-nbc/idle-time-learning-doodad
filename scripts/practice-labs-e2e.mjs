#!/usr/bin/env node
// Cross-origin Practice Labs round trip: DAU launches a Handbook v0.1 fixture.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const DAU_PORT = 8080;
const LAB_PORT = 4174;
const DAU = `http://127.0.0.1:${DAU_PORT}/`;
const LAB = `http://127.0.0.1:${LAB_PORT}`;
const cwd = fileURLToPath(new URL("..", import.meta.url));
const fixture = readFileSync(new URL("../public/practice-labs/handbook-v0.1.html", import.meta.url));

function fail(m) {
  console.error(`✖ ${m}`);
  process.exit(1);
}

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  fail(`server not ready: ${url}`);
}

const labServer = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(fixture);
});
await new Promise((resolve) => labServer.listen(LAB_PORT, "127.0.0.1", resolve));

const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const vite = spawn(NPM, ["run", "dev"], { cwd, stdio: "ignore", detached: true, shell: process.platform === "win32" });

try {
  await waitForServer(DAU);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e?.message || e)));

  await page.goto(`${DAU}labs`, { waitUntil: "domcontentloaded" });
  await page.getByText("External practice, local authority").first().waitFor({ timeout: 20_000 });
  console.log("✔ labs page rendered");

  await page.locator('input[name="lab-base"]').fill(LAB);
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Launch lab" }).click();
  const popup = await popupPromise;
  await popup.getByText("Handbook v0.1 fixture").waitFor({ timeout: 15_000 });
  console.log("✔ cross-origin Handbook fixture opened");

  await popup.getByRole("button", { name: "Reveal what the archive says" }).click();
  await page.getByText("Practice evidence recorded. Mastery was not assigned.").waitFor({ timeout: 10_000 });
  console.log("✔ untrusted result ingested as evidence");

  const progress = await page.evaluate(() => localStorage.getItem("dau-progress-v1"));
  if (progress) {
    const parsed = JSON.parse(progress);
    const blob = JSON.stringify(parsed);
    if (blob.includes("clank-systems-handbook") && blob.includes("intervalDays")) {
      fail("practice result leaked into progress/SRS");
    }
  }
  const evidence = await page.evaluate(() => localStorage.getItem("dau-practice-evidence-v1"));
  if (!evidence || !evidence.includes("inc-materialization")) fail("practice evidence missing");
  if (evidence.includes("masteryScore") || evidence.includes("intervalDays")) fail("evidence contains mastery fields");
  console.log("✔ progress/SRS store untouched; evidence stored separately");

  await popup.getByRole("button", { name: "Reveal what the archive says" }).click();
  await page.getByText("duplicate:").waitFor({ timeout: 10_000 });
  console.log("✔ duplicate result rejected");

  if (errors.length) fail(`page errors: ${errors.join("; ")}`);
  console.log("✔ no page errors");
  await browser.close();
  console.log("\npractice labs e2e passed");
} finally {
  try {
    process.kill(-vite.pid);
  } catch {}
  await new Promise((resolve) => labServer.close(resolve));
}
