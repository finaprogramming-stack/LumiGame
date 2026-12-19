/* =========================================================
   Kosti-Hudo · проверка доставки коммита на продакшен.
   Сервер подставляет в ?v= sha256 содержимого ассета (12 hex),
   поэтому совпадение хэшей из HTML прода с файлами public/
   доказывает, что на проде именно этот чекаут.
   Ждёт появления нового кода (для деплоя вне CI).
   Запуск: node scripts/verify-deploy.js [baseUrl]
   По умолчанию: https://www.kosti-hudo.online
   Настройки ожидания: VERIFY_ATTEMPTS (60) × VERIFY_DELAY_MS (20000)
   ========================================================= */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const BASE = (process.argv[2] || process.env.SITE_URL || "https://www.kosti-hudo.online").replace(/\/+$/, "");
const ATTEMPTS = Number(process.env.VERIFY_ATTEMPTS || 60);
const DELAY_MS = Number(process.env.VERIFY_DELAY_MS || 20000);
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");
const VERSIONED_ASSET = /(?:href|src)="(\/[^"?#]+)\?v=([0-9a-f]{6,32})"/g;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function localHash(url) {
  const file = path.resolve(PUBLIC_DIR, `.${url}`);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return null;
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  // В репозитории файлы лежат с LF, а Windows-чекаут (core.autocrlf) может
  // отдавать CRLF — нормализуем, иначе хэш разойдётся с продом.
  const content = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(content, "utf8").digest("hex").slice(0, 12);
}

async function probe() {
  const pageRes = await fetch(`${BASE}/`, { headers: { "cache-control": "no-cache", "user-agent": "KostiHudoVerifyDeploy/1.0" } });
  if (!pageRes.ok) return { ok: false, reason: `GET / -> ${pageRes.status}` };
  const html = await pageRes.text();
  const prodVersions = new Map();
  for (const match of html.matchAll(VERSIONED_ASSET)) {
    if (!prodVersions.has(match[1])) prodVersions.set(match[1], match[2]);
  }
  const mismatches = [];
  let matched = 0;
  for (const [url, prodHash] of prodVersions) {
    const local = localHash(url);
    if (!local) continue; // ассет генерируется на лету — сверять не с чем
    if (local === prodHash) matched += 1;
    else mismatches.push(`${url} prod=${prodHash} local=${local}`);
  }
  const healthRes = await fetch(`${BASE}/api/health`, { headers: { "cache-control": "no-cache", "user-agent": "KostiHudoVerifyDeploy/1.0" } });
  const health = healthRes.ok ? await healthRes.json().catch(() => null) : null;
  return {
    ok: healthRes.ok && matched > 0 && mismatches.length === 0,
    matched,
    total: prodVersions.size,
    mismatches,
    healthOk: healthRes.ok,
    startedAt: health && health.startedAt ? health.startedAt : "",
    reason: healthRes.ok ? "" : `GET /api/health -> ${healthRes.status}`,
  };
}

async function main() {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    let result;
    try {
      result = await probe();
    } catch (err) {
      result = { ok: false, reason: err.message };
    }
    const stamp = `[${attempt}/${ATTEMPTS}]`;
    if (result.ok) {
      console.log(`${stamp} OK: прод отдаёт ассеты этого коммита (${result.matched} из ${result.total} совпало, startedAt=${result.startedAt})`);
      process.exit(0);
    }
    const details = result.mismatches && result.mismatches.length
      ? `не совпало: ${result.mismatches.slice(0, 4).join("; ")}`
      : [result.reason, result.healthOk === undefined ? "" : `health=${result.healthOk}`].filter(Boolean).join(" ");
    console.log(`${stamp} ждём деплой — ${details}`);
    if (attempt < ATTEMPTS) await sleep(DELAY_MS);
  }
  console.error("::error::Прод так и не отдал ассеты этого коммита — деплой не доставлен");
  process.exit(1);
}

main();
