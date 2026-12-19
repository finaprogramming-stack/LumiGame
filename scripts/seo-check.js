/* =========================================================
   Kosti-Hudo · проверка SEO-слоя.
   Запуск: node scripts/seo-check.js [baseUrl]
   По умолчанию: http://127.0.0.1:3100
   Подходит и для продакшена:
     node scripts/seo-check.js https://www.kosti-hudo.online
   ========================================================= */
"use strict";

const http = require("node:http");
const https = require("node:https");
const zlib = require("node:zlib");
const { URL } = require("node:url");

const BASE = (process.argv[2] || "http://127.0.0.1:3100").replace(/\/+$/, "");
const results = [];
let failed = 0;

function check(name, condition, details = "") {
  const ok = Boolean(condition);
  if (!ok) failed += 1;
  results.push({ ok, name });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${details ? ` — ${details}` : ""}`);
}

function request(pathname, options = {}) {
  const { host, headers = {}, method = "GET" } = options;
  const target = new URL(pathname, BASE);
  const transport = target.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (target.protocol === "https:" ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method,
        headers: { "User-Agent": "KostiHudoSeoCheck/1.0", Accept: "*/*", ...(host ? { Host: host } : {}), ...headers },
        timeout: 15000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const buffer = Buffer.concat(chunks);
          let body = buffer.toString("utf8");
          try {
            if (res.headers["content-encoding"] === "gzip") body = zlib.gunzipSync(buffer).toString("utf8");
            else if (res.headers["content-encoding"] === "br") body = zlib.brotliDecompressSync(buffer).toString("utf8");
          } catch { /* тело останется как есть */ }
          resolve({ status: res.statusCode, headers: res.headers, body, bytes: buffer.length });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

function matchOne(source, regex) {
  const m = regex.exec(source);
  return m ? m[1] : null;
}

function collectLinks(html) {
  const links = new Set();
  const regex = /href="([^"]+)"/g;
  let m;
  while ((m = regex.exec(html))) {
    let href = m[1];
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    href = href.split("#")[0].split("?")[0];
    if (!href || href.startsWith("/api/")) continue;
    links.add(href);
  }
  return [...links];
}

(async () => {
  console.log(`\n=== Kosti-Hudo SEO check: ${BASE} ===\n`);

  // 1. robots.txt
  const robots = await request("/robots.txt");
  check("robots.txt → 200 text/plain", robots.status === 200 && /text\/plain/.test(robots.headers["content-type"] || ""), `${robots.status} ${robots.headers["content-type"]}`);
  check("robots.txt: Sitemap указан", robots.body.includes("Sitemap: https://www.kosti-hudo.online/sitemap.xml"));
  check("robots.txt: закрыты /admin и /api/", /Disallow: \/admin\b/.test(robots.body) && robots.body.includes("Disallow: /api/"));
  check("robots.txt: не блокирует CSS/JS (?v=)", !/^Disallow: \/\*\?$/m.test(robots.body));
  check("robots.txt: запрещены utm/ref/session", robots.body.includes("/*?utm_") && robots.body.includes("/*?ref=") && robots.body.includes("/*?session="));
  check("robots.txt: Crawl-delay для Яндекса", /User-agent: Yandex[\s\S]*Crawl-delay: \d+/.test(robots.body));

  // 2. sitemap.xml
  const sitemap = await request("/sitemap.xml");
  check("sitemap.xml → 200 XML", sitemap.status === 200 && /xml/.test(sitemap.headers["content-type"] || ""), `${sitemap.status} ${sitemap.headers["content-type"]}`);
  const locs = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  check("sitemap.xml: URL канонические (https://www.)", locs.length > 0 && locs.every((loc) => loc.startsWith("https://www.kosti-hudo.online/")), `${locs.length} URL`);
  check("sitemap.xml: без дублей", new Set(locs).size === locs.length);
  check("sitemap.xml: lastmod/changefreq/priority", /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemap.body) && sitemap.body.includes("<changefreq>") && sitemap.body.includes("<priority>"));
  check("sitemap.xml: приоритеты 1.0 / 0.8", sitemap.body.includes("<priority>1.0</priority>") && sitemap.body.includes("<priority>0.8</priority>"));

  // 3. manifest и иконки
  const manifest = await request("/manifest.webmanifest");
  let manifestJson = null;
  try { manifestJson = JSON.parse(manifest.body); } catch { /* ignore */ }
  check("manifest.webmanifest → 200 JSON", manifest.status === 200 && manifestJson !== null && /manifest\+json|application\/json/.test(manifest.headers["content-type"] || ""));
  check("manifest: иконки 192 и 512", Boolean(manifestJson && manifestJson.icons.some((i) => i.sizes === "192x192") && manifestJson.icons.some((i) => i.sizes === "512x512")));
  check("manifest: start_url/theme_color", Boolean(manifestJson && manifestJson.start_url === "/" && manifestJson.theme_color));
  for (const asset of ["/favicon.ico", "/favicon-32x32.png", "/favicon.svg", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/og-cover.png", "/seo.css"]) {
    const res = await request(asset);
    check(`asset ${asset} → 200`, res.status === 200, `${res.status} ${res.headers["content-type"]}`);
  }

  const home = await request("/");
  const allLinks = new Set(collectLinks(home.body));

  // 4. главная
  check("главная → 200 text/html", home.status === 200 && /text\/html/.test(home.headers["content-type"] || ""), `${home.bytes} bytes`);
  check("главная: canonical без параметров", home.body.includes('<link rel="canonical" href="https://www.kosti-hudo.online/">'));
  check("главная: title с ключевым запросом", /<title[^>]*>[^<]*Kosti-Hudo[^<]*<\/title>/.test(home.body));
  check("главная: meta description", /<meta name="description" content="[^"]{100,220}"/.test(home.body));
  check("главная: Open Graph + Twitter", home.body.includes('property="og:title"') && home.body.includes('name="twitter:card"'));
  check("главная: JSON-LD Organization/WebSite/FAQPage/HowTo/ItemList", ["Organization", "WebSite", "FAQPage", "HowTo", "ItemList"].every((t) => home.body.includes(`"@type":"${t}"`)));
  check("главная: видимый SEO-блок (о клубе, игры, шаги, FAQ)", home.body.includes('id="seo-hall-title"') && home.body.includes('class="seo-games-grid"') && home.body.includes('id="how-to-start"') && home.body.includes('id="faq"'));
  check("главная: ссылки на ключевые разделы", ["/games", "/faq", "/blog", "/about", "/contacts", "/terms", "/privacy", "/responsible-gaming"].every((p) => home.body.includes(`href="${p}"`)));
  check("главная: manifest + favicon link", home.body.includes('rel="manifest"') && home.body.includes('href="/favicon.ico"'));
  check("главная: один <title>", (home.body.match(/<title/g) || []).length === 1);
  check("главная: один <meta name=description>", (home.body.match(/<meta name="description"/g) || []).length === 1);
  const firstH1 = (/<h1\b[\s\S]*?<\/h1>/.exec(home.body) || [""])[0];
  check("главная: H1 лобби с ключевым запросом", firstH1.includes("Kosti-Hudo") && firstH1.includes("онлайн-казино"));
  check("главная: lang=ru и закрытый </html>", home.body.includes('<html lang="ru">') && home.body.includes("</html>"));
  check("главная: SPA-скрипты на месте (app.js, i18n.js, game-text.js)", home.body.includes("/app.js") && home.body.includes("/i18n.js") && home.body.includes("/game-text.js"));

  // 5. серверные страницы из sitemap
  const pages = [
    "/games",
    "/games/crash",
    "/games/slots",
    "/games/roulette",
    "/games/blackjack",
    "/games/plinko",
    "/games/limbo",
    "/games/hilo",
    "/games/keno",
    "/games/dice",
    "/games/coinflip",
    "/games/mines",
    "/games/tower",
    "/faq",
    "/about",
    "/contacts",
    "/terms",
    "/privacy",
    "/responsible-gaming",
    "/blog",
    "/blog/kak-vybrat-igru",
    "/blog/chto-takoe-rtp",
    "/blog/generator-sluchaynyh-chisel",
    "/blog/otvetstvennaya-igra",
    "/blog/bankroll-menedzhment",
    "/blog/mify-o-slotah",
  ];
  const titles = new Map();
  const descriptions = new Map();
  for (const page of pages) {
    const res = await request(page);
    const title = matchOne(res.body, /<title>([^<]*)<\/title>/);
    const description = matchOne(res.body, /<meta name="description" content="([^"]*)"/);
    const canonical = matchOne(res.body, /<link rel="canonical" href="([^"]*)"/);
    const hasLd = res.body.includes('type="application/ld+json"');
    const h1Count = (res.body.match(/<h1[\s>]/g) || []).length;
    check(`${page} → 200`, res.status === 200, `${res.status} ${res.bytes}b`);
    check(`${page}: title/description/canonical/JSON-LD/H1`, Boolean(title && description && canonical && hasLd && h1Count === 1), `h1=${h1Count}`);
    if (title) {
      if (!titles.has(title)) titles.set(title, []);
      titles.get(title).push(page);
    }
    if (description) {
      if (!descriptions.has(description)) descriptions.set(description, []);
      descriptions.get(description).push(page);
    }
    check(`${page}: canonical канонический`, canonical === `https://www.kosti-hudo.online${page}`, canonical || "");
    for (const link of collectLinks(res.body)) allLinks.add(link);
  }
  const dupTitles = [...titles.entries()].filter(([, list]) => list.length > 1);
  const dupDescriptions = [...descriptions.entries()].filter(([, list]) => list.length > 1);
  check("уникальные title у всех страниц", dupTitles.length === 0, dupTitles.map(([t, l]) => `${t} → ${l.join(",")}`).join(" | "));
  check("уникальные description у всех страниц", dupDescriptions.length === 0, dupDescriptions.map(([d, l]) => `${d.slice(0, 40)}… → ${l.join(",")}`).join(" | "));
  check("sitemap покрывает все проверенные страницы", pages.every((p) => locs.includes(`https://www.kosti-hudo.online${p}`)));

  // 6. закрытые разделы и health
  const admin = await request("/admin");
  check("/admin → 200 и X-Robots-Tag noindex", admin.status === 200 && /noindex/.test(String(admin.headers["x-robots-tag"] || "")), `${admin.status} ${admin.headers["x-robots-tag"]}`);
  const apiHealth = await request("/api/health");
  let apiHealthJson = null;
  try { apiHealthJson = JSON.parse(apiHealth.body); } catch { /* ignore */ }
  check("/api/health → 200 и status=ok", apiHealth.status === 200 && apiHealthJson && apiHealthJson.status === "ok", `${apiHealth.status} ${apiHealthJson ? apiHealthJson.status : ""}`);
  check("/api/health: X-Robots-Tag noindex", /noindex/.test(String(apiHealth.headers["x-robots-tag"] || "")));
  const seoHealth = await request("/api/seo-health");
  let seoHealthJson = null;
  try { seoHealthJson = JSON.parse(seoHealth.body); } catch { /* ignore */ }
  check("/api/seo-health → 200 ok", seoHealth.status === 200 && Boolean(seoHealthJson && seoHealthJson.ok), seoHealthJson ? `pages=${seoHealthJson.pages.checked}/${seoHealthJson.pages.total - 1}, urls=${seoHealthJson.sitemap.urls}` : "");
  const apiMissing = await request("/api/definitely-missing");
  check(
    "/api/definitely-missing → 404/405 и noindex",
    [404, 405].includes(apiMissing.status) && /noindex/.test(String(apiMissing.headers["x-robots-tag"] || "")),
    `${apiMissing.status} ${apiMissing.headers["x-robots-tag"]}`,
  );

  // 7. редиректы
  const trailing = await request("/games/");
  check("/games/ → 301 → /games", trailing.status === 301 && trailing.headers.location === "/games", `${trailing.status} ${trailing.headers.location}`);
  const upper = await request("/FAQ");
  check("/FAQ → 301 → /faq", upper.status === 301 && upper.headers.location === "/faq", `${upper.status} ${upper.headers.location}`);
  const upperGame = await request("/Games/Crash");
  check("/Games/Crash → 301 → /games/crash", upperGame.status === 301 && upperGame.headers.location === "/games/crash", `${upperGame.status} ${upperGame.headers.location}`);
  const indexHtml = await request("/index.html");
  check("/index.html → 301 → /", indexHtml.status === 301 && indexHtml.headers.location === "/", `${indexHtml.status} ${indexHtml.headers.location}`);
  const apex = await request("/?utm_source=test", { host: "kosti-hudo.online" });
  check("Host kosti-hudo.online → 301 на https://www.", apex.status === 301 && String(apex.headers.location).startsWith("https://www.kosti-hudo.online/"), `${apex.status} ${apex.headers.location}`);
  const httpWww = await request("/games", { host: "www.kosti-hudo.online", headers: { "X-Forwarded-Proto": "http" } });
  check("http://www (x-forwarded-proto http) → 301 https", httpWww.status === 301 && httpWww.headers.location === "https://www.kosti-hudo.online/games", `${httpWww.status} ${httpWww.headers.location}`);
  const trailingQuery = await request("/faq/?utm_source=x");
  check("/faq/?utm_source=x → 301 /faq?utm_source=x", trailingQuery.status === 301 && trailingQuery.headers.location === "/faq?utm_source=x", `${trailingQuery.status} ${trailingQuery.headers.location}`);
  const hsts = await request("/", { headers: { "X-Forwarded-Proto": "https" } });
  check("HSTS на https-запросе", /max-age=31536000/.test(String(hsts.headers["strict-transport-security"] || "")), String(hsts.headers["strict-transport-security"] || ""));
  const secHeaders = await request("/games");
  check("заголовки безопасности на странице", secHeaders.headers["x-content-type-options"] === "nosniff" && Boolean(secHeaders.headers["content-security-policy"]));

  // 8. 404
  const nf = await request("/no-such-page-xyz");
  check("/no-such-page-xyz → 404 HTML", nf.status === 404 && /text\/html/.test(nf.headers["content-type"] || ""), `${nf.status}`);
  check("404: noindex + кастомный контент", /noindex/.test(nf.body) && nf.body.includes("Страница не найдена"));
  check("404: X-Robots-Tag noindex", /noindex/.test(String(nf.headers["x-robots-tag"] || "")));
  const nfGame = await request("/games/unknown-game");
  check("/games/unknown-game → 404", nfGame.status === 404);
  const nfBlog = await request("/blog/unknown-post");
  check("/blog/unknown-post → 404", nfBlog.status === 404);
  const nfAsset = await request("/missing-image.png");
  check("/missing-image.png → 404", nfAsset.status === 404);

  // 9. внутренние ссылки без битых
  allLinks.delete("/");
  const broken = [];
  for (const link of [...allLinks].sort()) {
    const res = await request(link);
    if (![200, 301, 302].includes(res.status)) broken.push(`${link} → ${res.status}`);
  }
  check(`внутренние ссылки без битых (${allLinks.size} шт.)`, broken.length === 0, broken.join(" | "));

  // 10. методы и сжатие
  const head = await request("/games/crash", { method: "HEAD" });
  check("HEAD /games/crash → 200", head.status === 200);
  const ge = await request("/and-404-check", { headers: { "Accept-Encoding": "gzip, br" } });
  check("сжатие gzip/br работает на HTML", ge.headers["content-encoding"] === "gzip" || ge.headers["content-encoding"] === "br", String(ge.headers["content-encoding"] || ""));
  const etagRes = await request("/sitemap.xml");
  check("ETag на sitemap.xml", Boolean(etagRes.headers.etag));

  // 11. структура HTML: уникальные id на главной и баланс тегов на серверных страницах
  const homeIds = [...home.body.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const dupIds = [...new Set(homeIds.filter((id, index) => homeIds.indexOf(id) !== index))];
  check("главная: нет дублей id", dupIds.length === 0, dupIds.join(", "));
  for (const page of ["/games", "/games/crash", "/faq", "/blog/chto-takoe-rtp", "/about"]) {
    const res = await request(page);
    const unbalanced = [];
    for (const tag of ["div", "section", "article", "nav", "ul", "ol", "li", "details", "header", "footer", "main", "p"]) {
      const open = (res.body.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length;
      const close = (res.body.match(new RegExp(`</${tag}>`, "g")) || []).length;
      if (open !== close) unbalanced.push(`${tag}:${open}/${close}`);
    }
    check(`${page}: сбалансированные теги`, unbalanced.length === 0, unbalanced.join(", "));
    check(`${page}: нет дублей id`, (() => { const ids = [...res.body.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]); return new Set(ids).size === ids.length; })());
  }

  // 12. SPA-API не затронуты
  for (const endpoint of ["/api/club/pulse", "/api/crash/state", "/app.js", "/styles.css", "/admin"]) {
    const res = await request(endpoint);
    check(`регрессия: ${endpoint} → 200`, res.status === 200, `${res.status}`);
  }

  console.log(`\n=== ИТОГО: ${results.length - failed} PASS / ${failed} FAIL ===\n`);
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error("SEO check crashed:", error.message);
  process.exit(2);
});
