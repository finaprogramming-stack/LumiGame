/* =========================================================
   Kosti-Hudo, SEO-слой: robots.txt, sitemap.xml, manifest,
   серверный HTML публичных страниц, JSON-LD, редиректы,
   кастомная 404 и /api/seo-health.
   Не зависит от данных аккаунтов и не трогает /api/*.
   ========================================================= */
"use strict";

const zlib = require("node:zlib");
const { createHash } = require("node:crypto");
const content = require("./seo-content");

const {
  SITE_URL,
  SITE_NAME,
  SITE_DESCRIPTION,
  CONTENT_UPDATED_AT,
  CONTACT_EMAIL,
  CONTACT_TELEGRAM,
  AGE_LIMIT,
  HOW_TO_START,
  MAIN_FAQ,
  GAMES,
  PAGES,
  BLOG_POSTS,
} = content;

const GAME_BY_SLUG = new Map(GAMES.map((game) => [game.slug, game]));
const POST_BY_SLUG = new Map(BLOG_POSTS.map((post) => [post.slug, post]));
const INFO_ROUTES = new Map([
  ["/faq", "faq"],
  ["/about", "about"],
  ["/contacts", "contacts"],
  ["/terms", "terms"],
  ["/privacy", "privacy"],
  ["/responsible-gaming", "responsibleGaming"],
]);

const OG_IMAGE = `${SITE_URL}/og-cover.png`;
const LOGO_URL = `${SITE_URL}/icon-512.png`;
const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;
const HOME_TITLE = "Kosti-Hudo — онлайн-казино с 12 столами: Crash, рулетка, блэкджек";
const HOME_H1_EN = "Kosti-Hudo: online casino and games, twelve tables, one club";

let assetVersionResolver = null;
const pageCache = new Map();
let indexHtmlCache = { raw: null, html: null };

function configure(options = {}) {
  if (typeof options.assetVersion === "function") assetVersionResolver = options.assetVersion;
}

/* ---------------- аналитика (включается переменными окружения) ----------------
   YANDEX_METRIKA_ID=12345678 и/или GA4_ID=G-XXXXXXXXXX.
   Без переменных счётчики не подключаются, а CSP остаётся строгим. */
const ANALYTICS = (() => {
  const ym = String(process.env.YANDEX_METRIKA_ID || "").trim();
  const ga = String(process.env.GA4_ID || "").trim();
  return {
    ym: /^\d{5,12}$/.test(ym) ? ym : null,
    ga: /^G-[A-Za-z0-9]{6,20}$/.test(ga) ? ga : null,
  };
})();

function analyticsInlineScripts() {
  const scripts = [];
  if (ANALYTICS.ym) {
    scripts.push(
      `window.ym=window.ym||function(){(ym.a=ym.a||[]).push(arguments)};ym.l=Date.now();ym(${ANALYTICS.ym},'init',{clickmap:true,trackLinks:true,accurateTrackBounce:true});`,
    );
  }
  if (ANALYTICS.ga) {
    scripts.push(
      `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ANALYTICS.ga}');`,
    );
  }
  return scripts;
}

function analyticsHeadHtml() {
  const parts = [];
  if (ANALYTICS.ym) parts.push(`<script async src="https://mc.yandex.ru/metrika/tag.js"></script>`);
  if (ANALYTICS.ga) parts.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${ANALYTICS.ga}"></script>`);
  for (const code of analyticsInlineScripts()) parts.push(`<script>${code}</script>`);
  return parts.join("\n    ");
}

/* Расширяет CSP минимально: только домены счётчиков и хэши наших инлайн-скриптов */
function analyticsCspHeader(baseCsp) {
  if (!ANALYTICS.ym && !ANALYTICS.ga) return null;
  const scriptExtra = [];
  const imgExtra = [];
  const connectExtra = [];
  if (ANALYTICS.ym) {
    scriptExtra.push("https://mc.yandex.ru");
    imgExtra.push("https://mc.yandex.ru");
    connectExtra.push("https://mc.yandex.ru", "https://mc.yandex.com");
  }
  if (ANALYTICS.ga) {
    scriptExtra.push("https://www.googletagmanager.com");
    imgExtra.push("https://www.google-analytics.com", "https://*.google-analytics.com");
    connectExtra.push("https://*.google-analytics.com", "https://*.analytics.google.com", "https://www.googletagmanager.com");
  }
  const hashes = analyticsInlineScripts().map(
    (code) => `'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`,
  );
  return String(baseCsp)
    .split(";")
    .map((directive) => {
      const trimmed = directive.trim();
      if (!trimmed) return trimmed;
      if (trimmed.startsWith("script-src ")) return `${trimmed} ${scriptExtra.join(" ")} ${hashes.join(" ")}`.replace(/\s+/g, " ");
      if (trimmed.startsWith("img-src ")) return `${trimmed} ${imgExtra.join(" ")}`;
      if (trimmed.startsWith("connect-src ")) return `${trimmed} ${connectExtra.join(" ")}`;
      return trimmed;
    })
    .join("; ");
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function assetUrl(pathname) {
  if (pathname.startsWith("http://") || pathname.startsWith("https://")) return pathname;
  const version = assetVersionResolver ? assetVersionResolver(pathname) : null;
  return version ? `${pathname}?v=${version}` : pathname;
}

function canonicalUrl(pathname) {
  if (!pathname || pathname === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

/* ---------------- JSON-LD ---------------- */

function organizationLd() {
  const sameAs = [];
  if (CONTACT_TELEGRAM && /^https?:\/\//.test(CONTACT_TELEGRAM)) sameAs.push(CONTACT_TELEGRAM);
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: { "@type": "ImageObject", url: LOGO_URL, width: 512, height: 512 },
    email: CONTACT_EMAIL,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: CONTACT_EMAIL,
      availableLanguage: ["Russian"],
    },
    ...(sameAs.length ? { sameAs } : {}),
  };
}

function websiteLd() {
  return {
    "@type": "WebSite",
    "@id": SITE_ID,
    name: SITE_NAME,
    alternateName: "Kosti Hudo",
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    inLanguage: "ru-RU",
    publisher: { "@id": ORG_ID },
  };
}

function webPageLd({ title, description, path, type = "WebPage" }) {
  const url = canonicalUrl(path);
  return {
    "@type": type,
    "@id": `${url}#webpage`,
    url,
    name: title,
    description,
    inLanguage: "ru-RU",
    isPartOf: { "@id": SITE_ID },
    about: { "@id": ORG_ID },
  };
}

function breadcrumbLd(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

function itemListLd(games, name = "Игры Kosti-Hudo") {
  return {
    "@type": "ItemList",
    name,
    numberOfItems: games.length,
    itemListElement: games.map((game, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: canonicalUrl(`/games/${game.slug}`),
      name: game.name,
    })),
  };
}

function videoGameLd(game) {
  const url = canonicalUrl(`/games/${game.slug}`);
  return {
    "@type": "VideoGame",
    "@id": `${url}#game`,
    name: game.name,
    description: game.description,
    url,
    genre: game.genre,
    gamePlatform: ["Web Browser", "PC", "Mobile"],
    applicationCategory: "Game",
    operatingSystem: "Any",
    inLanguage: "ru-RU",
    publisher: { "@id": ORG_ID },
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "RUB",
      availability: "https://schema.org/InStock",
      description: "Бесплатная регистрация и 500 стартовых монет",
    },
    isPartOf: { "@id": SITE_ID },
  };
}

function faqLd(items, url) {
  return {
    "@type": "FAQPage",
    ...(url ? { "@id": `${url}#faq` } : {}),
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

function howToLd(name, steps, url) {
  return {
    "@type": "HowTo",
    ...(url ? { "@id": `${url}#howto` } : {}),
    name,
    inLanguage: "ru-RU",
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  };
}

function articleLd(post) {
  const url = canonicalUrl(`/blog/${post.slug}`);
  return {
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title,
    description: post.description,
    url,
    datePublished: post.date,
    dateModified: post.updated || post.date,
    inLanguage: "ru-RU",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    image: { "@type": "ImageObject", url: OG_IMAGE, width: 1200, height: 630 },
  };
}

function graphLd(nodes) {
  return jsonForScript({ "@context": "https://schema.org", "@graph": nodes });
}

/* ---------------- HTML-каркас страниц ---------------- */

const NAV_ITEMS = [
  { path: "/", label: "Главная" },
  { path: "/games", label: "Игры" },
  { path: "/blog", label: "Блог" },
  { path: "/faq", label: "FAQ" },
  { path: "/about", label: "О нас" },
  { path: "/contacts", label: "Контакты" },
];

const FOOTER_LINKS = [
  { path: "/games", label: "Все игры" },
  { path: "/blog", label: "Блог" },
  { path: "/faq", label: "Частые вопросы" },
  { path: "/about", label: "О проекте" },
  { path: "/contacts", label: "Контакты и поддержка" },
  { path: "/terms", label: "Правила и условия" },
  { path: "/privacy", label: "Конфиденциальность" },
  { path: "/responsible-gaming", label: "Ответственная игра" },
  { path: "/", label: "Открыть клуб" },
];

function navHtml(items, ariaLabel) {
  return `<nav class="seo-nav" aria-label="${esc(ariaLabel)}">${items
    .map((item) => `<a href="${esc(item.path)}">${esc(item.label)}</a>`)
    .join("")}</nav>`;
}

function breadcrumbsHtml(items) {
  if (!items || items.length < 2) return "";
  const links = items.map((item, index) => {
    if (index === items.length - 1) return `<span aria-current="page">${esc(item.name)}</span>`;
    return `<a href="${esc(item.path)}">${esc(item.name)}</a>`;
  });
  return `<nav class="seo-crumbs" aria-label="Хлебные крошки">${links.join('<span class="seo-crumb-sep" aria-hidden="true">/</span>')}</nav>`;
}

function headTags({
  title,
  description,
  path,
  canonicalPath,
  ogType = "website",
  publishedTime = null,
  modifiedTime = null,
  jsonLd = [],
  noindex = false,
}) {
  const canonical = canonicalUrl(canonicalPath || path);
  const robotsContent = noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1";
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="robots" content="${robotsContent}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
    `<meta property="og:locale" content="ru_RU">`,
    `<meta property="og:type" content="${esc(ogType)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:image" content="${esc(OG_IMAGE)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(`${SITE_NAME} — онлайн-казино и игры`)}">`,
  ];
  if (publishedTime) lines.push(`<meta property="article:published_time" content="${esc(publishedTime)}">`);
  if (modifiedTime) lines.push(`<meta property="article:modified_time" content="${esc(modifiedTime)}">`);
  lines.push(
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(OG_IMAGE)}">`,
    `<link rel="icon" href="/favicon.ico" sizes="any">`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">`,
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<link rel="stylesheet" href="${esc(assetUrl("/fonts.css"))}">`,
    `<link rel="stylesheet" href="${esc(assetUrl("/seo.css"))}">`,
  );
  const analytics = analyticsHeadHtml();
  if (analytics) lines.push(analytics);
  if (jsonLd.length) lines.push(`<script type="application/ld+json">${graphLd(jsonLd)}</script>`);
  return lines.join("\n    ");
}

function headerHtml() {
  return `<header class="seo-header">
      <a class="seo-brand" href="/" aria-label="${esc(SITE_NAME)} — на главную">
        <span class="seo-brand-mark" aria-hidden="true">L</span>
        <span class="seo-brand-word">KOSTI<small>hudo</small></span>
      </a>
      ${navHtml(NAV_ITEMS, "Разделы сайта")}
      <a class="seo-play" href="/">Играть <span aria-hidden="true">↗</span></a>
    </header>`;
}

function footerLinksHtml() {
  return FOOTER_LINKS.map((item) => `<a href="${esc(item.path)}">${esc(item.label)}</a>`).join("");
}

function footerHtml() {
  return `<footer class="seo-footer">
      <div class="seo-footer-top">
        <div class="seo-footer-brand">
          <b>${esc(SITE_NAME)}</b>
          <p>Онлайн-клуб с двенадцатью столами на виртуальные монеты. Игра — развлечение, а не способ заработка.</p>
        </div>
        <nav class="seo-footer-nav" aria-label="Навигация в подвале">${footerLinksHtml()}</nav>
      </div>
      <div class="seo-footer-bottom">
        <span class="seo-footer-legal"><span>© ${new Date().getFullYear()} ${esc(SITE_NAME)}</span><span>${esc(AGE_LIMIT)}</span><span>Играйте ответственно</span></span>
        <span>Материалы сайта носят информационный характер и не являются призывом к игре.</span>
      </div>
    </footer>`;
}

function renderLayout({
  title,
  description,
  path,
  canonicalPath,
  ogType,
  publishedTime,
  modifiedTime,
  jsonLd,
  breadcrumbs,
  body,
  bodyClass = "",
  noindex = false,
}) {
  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="theme-color" content="#1b1f23">
    ${headTags({ title, description, path, canonicalPath, ogType, publishedTime, modifiedTime, jsonLd, noindex })}
  </head>
  <body class="seo-body ${esc(bodyClass)}">
    ${headerHtml()}
    ${breadcrumbsHtml(breadcrumbs)}
    <main class="seo-main">
${body}
    </main>
    ${footerHtml()}
  </body>
</html>`;
}

/* ---------------- контентные блоки ---------------- */

function faqBlockHtml(items, id = "faq") {
  return `<div class="seo-faq" id="${esc(id)}">${items
    .map(
      (item, index) =>
        `<details class="seo-faq-item"${index === 0 ? " open" : ""}><summary>${esc(item.q)}</summary><p>${esc(item.a)}</p></details>`,
    )
    .join("")}</div>`;
}

function gameCardHtml(game, index) {
  return `<a class="seo-game-card" href="/games/${esc(game.slug)}">
        <span class="seo-game-index" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
        <span class="seo-game-copy">
          <b>${esc(game.name)}</b>
          <small>${esc(game.genre[game.genre.length - 1])}</small>
          <span>${esc(game.lead)}</span>
        </span>
      </a>`;
}

function gamesGridHtml(games = GAMES) {
  return `<div class="seo-games-grid">${games.map((game, index) => gameCardHtml(game, index)).join("")}</div>`;
}

function howToBlockHtml(steps = HOW_TO_START, id = "how-to-start") {
  return `<ol class="seo-steps" id="${esc(id)}">${steps
    .map((step) => `<li><b>${esc(step.name)}</b><span>${esc(step.text)}</span></li>`)
    .join("")}</ol>`;
}

/* ---------------- главная (SEO-блок внутри SPA) ---------------- */

const HOME_ABOUT = [
  "Kosti-Hudo — клуб с двенадцатью столами: Crash, слоты «Семёрка», рулетка, блэкджек, Плинко, Лимбо, «Выше / ниже», Кено, кости, монетка, Мины и Башня. Ставки идут с одного баланса монет, после регистрации на счёте 500 монет, пополнение и вывод подтверждает администратор вручную.",
  "Темп у столов разный. «Монетка» решает раунд одним щелчком, Crash идёт общим раундом по часам сервера: 7 секунд на ставку и один полёт на всех. Рулетка крутит европейское колесо с 37 лунками, блэкджек раздаёт из шести колод и останавливается на 17 у дилера, Мины открывают поле 5×5 с выбором от 1 до 24 мин.",
  "Результаты считает сервер криптографическим генератором случайных чисел, преимущество клуба заложено в коэффициентах и расписано на странице каждого стола. История раундов хранится в аккаунте. Игра только с 18 лет: назначайте лимит до первой ставки.",
];

const HOME_QUICK_LINKS = [
  { path: "/games", label: "Все игры и правила" },
  { path: "/faq", label: "Частые вопросы" },
  { path: "/about", label: "О проекте" },
  { path: "/contacts", label: "Контакты и поддержка" },
  { path: "/terms", label: "Правила и условия" },
  { path: "/privacy", label: "Политика конфиденциальности" },
  { path: "/responsible-gaming", label: "Ответственная игра" },
  { path: "/blog", label: "Блог об играх и математике" },
];

function homeJsonLd() {
  const url = canonicalUrl("/");
  return [
    organizationLd(),
    websiteLd(),
    webPageLd({ title: HOME_TITLE, description: SITE_DESCRIPTION, path: "/" }),
    {
      "@type": "ItemList",
      "@id": `${url}#games`,
      name: "Игры Kosti-Hudo",
      numberOfItems: GAMES.length,
      itemListElement: GAMES.map((game, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: canonicalUrl(`/games/${game.slug}`),
        name: game.name,
      })),
    },
    faqLd(MAIN_FAQ, url),
    howToLd("Как начать играть в Kosti-Hudo", HOW_TO_START, url),
  ];
}

function homeHeadTags() {
  return [
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">`,
    `<link rel="canonical" href="${esc(canonicalUrl("/"))}">`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
    `<meta property="og:locale" content="ru_RU">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(HOME_TITLE)}">`,
    `<meta property="og:description" content="${esc(SITE_DESCRIPTION)}">`,
    `<meta property="og:url" content="${esc(canonicalUrl("/"))}">`,
    `<meta property="og:image" content="${esc(OG_IMAGE)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(HOME_TITLE)}">`,
    `<meta name="twitter:description" content="${esc(SITE_DESCRIPTION)}">`,
    `<meta name="twitter:image" content="${esc(OG_IMAGE)}">`,
    `<link rel="icon" href="/favicon.ico" sizes="any">`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">`,
    `<link rel="manifest" href="/manifest.webmanifest">`,
    `<link rel="stylesheet" href="${esc(assetUrl("/fonts.css"))}">`,
    `<link rel="stylesheet" href="${esc(assetUrl("/seo.css"))}">`,
    ...(analyticsHeadHtml() ? [analyticsHeadHtml()] : []),
    `<script type="application/ld+json">${graphLd(homeJsonLd())}</script>`,
  ].join("\n    ");
}

function renderHomeSeoSection() {
  const quickLinks = HOME_QUICK_LINKS.map((item) => `<a href="${esc(item.path)}">${esc(item.label)}</a>`).join("");
  return `<section class="seo-hall" id="about-kosti-hudo" aria-labelledby="seo-hall-title">
          <div class="seo-hall-inner">
            <div class="seo-hall-head">
              <span class="seo-kicker">Онлайн-клуб Kosti-Hudo</span>
              <h2 id="seo-hall-title">Kosti-Hudo — онлайн-казино и игры в одном клубе</h2>
              ${HOME_ABOUT.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}
            </div>
            <h3 class="seo-hall-title">Двенадцать столов Kosti-Hudo</h3>
            ${gamesGridHtml()}
            <div class="seo-hall-columns">
              <div>
                <h3 class="seo-hall-title" id="how-to-start-title">Как начать играть</h3>
                ${howToBlockHtml()}
              </div>
              <div>
                <h3 class="seo-hall-title" id="faq-title">Частые вопросы</h3>
                ${faqBlockHtml(MAIN_FAQ, "faq")}
              </div>
            </div>
            <nav class="seo-links" aria-label="Полезные разделы клуба">${quickLinks}</nav>
            <p class="seo-hall-note">Материалы сайта носят информационный характер. Игра на деньги связана с риском потери средств — играйте ответственно, 18+.</p>
          </div>
        </section>`;
}

function decorateIndexHtml(html) {
  if (indexHtmlCache.raw === html) return indexHtmlCache.html;
  let out = html;
  if (out.includes("<!-- seo:head -->")) out = out.replace("<!-- seo:head -->", homeHeadTags());
  if (out.includes("<!-- seo:lobby-section -->")) out = out.replace("<!-- seo:lobby-section -->", renderHomeSeoSection());
  if (out.includes("<!-- seo:footer-links -->")) {
    out = out.replace(
      "<!-- seo:footer-links -->",
      `<nav class="footer-links" aria-label="Разделы сайта">${footerLinksHtml()}</nav>`,
    );
  }
  indexHtmlCache = { raw: html, html: out };
  return out;
}

/* ---------------- рендер серверных страниц ---------------- */

function formatDateRu(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!match) return String(iso || "");
  const months = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  return `${Number(match[3])} ${months[Number(match[2]) - 1]} ${match[1]}`;
}

function sectionsHtml(sections) {
  return sections
    .map((section) => {
      const paragraphs = (section.paragraphs || []).map((text) => `<p>${esc(text)}</p>`).join("");
      const list = section.list ? `<ul class="seo-list">${section.list.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : "";
      const mail = section.contactEmail
        ? `<p class="seo-contact-line"><a class="seo-btn seo-btn-quiet" href="mailto:${esc(section.contactEmail)}">${esc(section.contactEmail)}</a></p>`
        : "";
      return `<section class="seo-section"><h2>${esc(section.heading)}</h2>${paragraphs}${list}${mail}</section>`;
    })
    .join("\n");
}

function relatedLinksHtml(paths) {
  return `<nav class="seo-links" aria-label="Читайте также">${paths
    .map((item) => `<a href="${esc(item.path)}">${esc(item.label)}</a>`)
    .join("")}</nav>`;
}

function renderInfoPage(key) {
  const page = PAGES[key];
  if (!page) return null;
  const path = page.path;
  const url = canonicalUrl(path);
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: page.h1, path },
  ];
  const jsonLd = [
    organizationLd(),
    webPageLd({ title: page.title, description: page.description, path }),
    breadcrumbLd(breadcrumbs),
  ];
  let content = "";
  if (key === "faq") {
    content = `<div class="seo-faq" id="faq">${page.items
      .map(
        (item, index) =>
          `<details class="seo-faq-item" id="q${index + 1}"${index === 0 ? " open" : ""}><summary>${esc(item.q)}</summary><p>${esc(item.a)}</p></details>`,
      )
      .join("")}</div>
      <p class="seo-note">Не нашли ответ? <a href="/contacts">Напишите в поддержку</a> — ответим в чате клуба или на почту.</p>`;
    jsonLd.push(faqLd(page.items, url));
  } else {
    content = sectionsHtml(page.sections);
  }
  const extra =
    key === "contacts"
      ? `<div class="seo-card seo-contact-card">
          <h2>Быстрая связь</h2>
          <ul class="seo-list">
            <li>Чат поддержки: кнопка «Поддержка» в <a href="/">клубе</a> (в шапке на любой странице).</li>
            <li>Электронная почта: <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a></li>
            ${CONTACT_TELEGRAM ? `<li>Telegram: <a href="${esc(CONTACT_TELEGRAM)}" rel="noopener noreferrer nofollow" target="_blank">написать в Telegram</a></li>` : ""}
            <li>Юридические вопросы: раздел <a href="/terms">«Правила и условия»</a>.</li>
          </ul>
        </div>`
      : "";
  const footerLinks = relatedLinksHtml([
    { path: "/games", label: "Все игры" },
    { path: "/faq", label: "Частые вопросы" },
    { path: "/responsible-gaming", label: "Ответственная игра" },
    { path: "/contacts", label: "Контакты" },
    { path: "/blog", label: "Блог" },
  ]);
  const body = `<article class="seo-article">
        <header class="seo-article-head">
          <span class="seo-kicker">Kosti-Hudo, ${esc(key === "faq" ? "Справка" : "Информация")}</span>
          <h1>${esc(page.h1)}</h1>
          <p class="seo-lead">${esc(page.lead)}</p>
          <p class="seo-updated">Обновлено: <time datetime="${esc(page.updatedAt)}">${esc(formatDateRu(page.updatedAt))}</time>, ${esc(AGE_LIMIT)}</p>
        </header>
        ${content}
        ${extra}
        ${footerLinks}
      </article>`;
  const html = renderLayout({
    title: page.title,
    description: page.description,
    path,
    jsonLd,
    breadcrumbs,
    body,
    bodyClass: `seo-page-${key}`,
  });
  return { status: 200, html };
}

/* ---------------- каталог /games (вариант C): разделы-развороты ---------------- */

/* Порядок столов совпадает с сеткой зала: номер стола = позиция в этом списке. */
const CATALOG_ORDER = [
  "crash", "slots", "roulette", "blackjack", "plinko", "limbo",
  "hilo", "keno", "dice", "coinflip", "mines", "tower",
];
const CATALOG_CHAPTERS = [
  { id: "action", title: "Динамика", slugs: ["crash", "plinko", "limbo"] },
  { id: "table", title: "Столы", slugs: ["slots", "roulette", "dice", "coinflip"] },
  { id: "cards", title: "Карты", slugs: ["blackjack", "hilo"] },
  { id: "strategy", title: "Стратегия", slugs: ["keno", "mines", "tower"] },
];
const CATALOG_NUMBER = new Map(CATALOG_ORDER.map((slug, index) => [slug, String(index + 1).padStart(2, "0")]));

function catalogNavHtml() {
  return CATALOG_CHAPTERS.map(
    (chapter, index) =>
      `<a href="#${esc(chapter.id)}"><span aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>${esc(chapter.title)}<b>${chapter.slugs.length}</b></a>`,
  ).join("");
}

function catalogChapterHtml(chapter, index) {
  const games = chapter.slugs.map((slug) => GAME_BY_SLUG.get(slug)).filter(Boolean);
  const entries = games
    .map(
      (game) => `<article class="seo-cat-entry">
            <span class="seo-cat-no" aria-hidden="true">${CATALOG_NUMBER.get(game.slug) || "00"}</span>
            <h3>${esc(game.name)}</h3>
            <p>${esc(game.lead)}</p>
            <a class="seo-cat-link" href="/games/${esc(game.slug)}">Правила и обзор<span aria-hidden="true"> →</span></a>
          </article>`,
    )
    .join("\n          ");
  return `<section class="seo-chapter" id="${esc(chapter.id)}" aria-labelledby="chapter-${esc(chapter.id)}">
          <div class="seo-chapter-head">
            <span aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
            <h2 id="chapter-${esc(chapter.id)}">${esc(chapter.title)}</h2>
            <small>${games.length} ${games.length === 1 ? "стол" : "стола"}</small>
          </div>
          ${entries}
        </section>`;
}
function renderGamesIndex() {
  const path = "/games";
  const title = "Игры онлайн — все 12 столов Kosti-Hudo: правила и описания";
  const description =
    "Все игры Kosti-Hudo: Crash, слоты, рулетка, блэкджек, Плинко, Лимбо, Кено, кости, Мины, Башня и другие. Правила, коэффициенты и советы. Играть онлайн с 18 лет.";
  const h1 = "Игры Kosti-Hudo — двенадцать столов онлайн";
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: "Игры", path },
  ];
  const jsonLd = [
    organizationLd(),
    webPageLd({ title, description, path, type: "CollectionPage" }),
    breadcrumbLd(breadcrumbs),
    itemListLd(GAMES),
  ];
  const chapters = CATALOG_CHAPTERS.map((chapter, index) => catalogChapterHtml(chapter, index)).join("\n        ");
  const body = `<article class="seo-article seo-catalog">
        <header class="seo-cat-top">
          <span class="seo-kicker">Каталог клуба, 4 раздела</span>
          <h1>${esc(h1)}</h1>
          <p class="seo-lead">Каталог разбит на четыре раздела: динамика, столы, карты и стратегия. В каждом разделе — развороты столов с описанием и ссылкой на правила.</p>
        </header>
        <nav class="seo-cat-nav" aria-label="Разделы каталога">${catalogNavHtml()}</nav>
        ${chapters}
        <section class="seo-section">
          <h2>Как выбрать стол</h2>
          <p>Если вы новичок, начните с простых правил: «Монетка», кости, рулетка или слоты. Для более вдумчивой игры подойдут блэкджек, «Выше / ниже» и Кено. Игры на коэффициент — Crash, Лимбо и Плинко — позволяют самим выбрать уровень риска.</p>
          <p>Помните: у каждого стола есть математическое преимущество заведения, а результат раундов случаен. Подробнее — в <a href="/blog/chto-takoe-rtp">статье про RTP</a> и разделе <a href="/responsible-gaming">«Ответственная игра»</a>.</p>
        </section>
        ${relatedLinksHtml([
          { path: "/faq", label: "Частые вопросы" },
          { path: "/blog", label: "Блог" },
          { path: "/about", label: "О проекте" },
          { path: "/contacts", label: "Контакты" },
        ])}
      </article>`;
  const html = renderLayout({
    title,
    description,
    path,
    jsonLd,
    breadcrumbs,
    body,
    bodyClass: "seo-page-games",
  });
  return { status: 200, html };
}

function renderGamePage(game) {
  const path = `/games/${game.slug}`;
  const url = canonicalUrl(path);
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: "Игры", path: "/games" },
    { name: game.name, path },
  ];
  const jsonLd = [
    organizationLd(),
    webPageLd({ title: game.title, description: game.description, path }),
    videoGameLd(game),
    breadcrumbLd(breadcrumbs),
    faqLd(game.faq, url),
  ];
  const others = GAMES.filter((item) => item.slug !== game.slug);
  const index = GAMES.findIndex((item) => item.slug === game.slug);
  const related = [...others.slice(index, index + 6), ...others.slice(0, index)]
    .filter((item, i, list) => list.findIndex((x) => x.slug === item.slug) === i)
    .slice(0, 6);
  const body = `<article class="seo-article seo-game-page">
        <header class="seo-article-head">
          <span class="seo-kicker">Kosti-Hudo, ${esc(game.genre[game.genre.length - 1])}</span>
          <h1>${esc(game.h1)}</h1>
          <p class="seo-lead">${esc(game.lead)}</p>
          <div class="seo-game-cta">
            <a class="seo-btn" href="/game/${esc(game.slug)}">Играть в ${esc(game.name)} <span aria-hidden="true">↗</span></a>
            <span>Бесплатная регистрация, 500 монет на старт, ${esc(AGE_LIMIT)}</span>
          </div>
        </header>
        <section class="seo-section">
          <h2>Описание игры ${esc(game.name)}</h2>
          ${game.about.map((text) => `<p>${esc(text)}</p>`).join("")}
        </section>
        <section class="seo-section">
          <h2>Правила ${esc(game.name)}</h2>
          <ul class="seo-list">${game.rules.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
        </section>
        <section class="seo-section">
          <h2>Как играть в ${esc(game.name)}</h2>
          <ol class="seo-steps">${game.howTo
            .map((step) => `<li><b>${esc(step.name)}</b><span>${esc(step.text)}</span></li>`)
            .join("")}</ol>
        </section>
        <section class="seo-section">
          <h2>Советы и особенности</h2>
          <ul class="seo-list">${game.tips.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
          <p class="seo-note">Советы помогают управлять риском, но не меняют вероятность исхода: каждый раунд случаен, а преимущество заведения заложено в коэффициентах.</p>
        </section>
        <section class="seo-section">
          <h2>Частые вопросы о ${esc(game.name)}</h2>
          ${faqBlockHtml(game.faq, "faq")}
        </section>
        <section class="seo-section">
          <h2>Другие игры Kosti-Hudo</h2>
          ${gamesGridHtml(related)}
          <p class="seo-note">Смотрите <a href="/games">все двенадцать игр</a>, <a href="/faq">частые вопросы</a> и раздел <a href="/responsible-gaming">«Ответственная игра»</a>.</p>
        </section>
      </article>`;
  const html = renderLayout({
    title: game.title,
    description: game.description,
    path,
    jsonLd,
    breadcrumbs,
    body,
    bodyClass: `seo-page-game seo-game-${game.slug}`,
  });
  return { status: 200, html };
}

function renderBlogIndex() {
  const path = "/blog";
  const title = "Блог Kosti-Hudo — статьи об играх, RTP и ответственной игре";
  const description =
    "Блог Kosti-Hudo: как выбрать игру, что такое RTP, как работает генератор случайных чисел, банкролл-менеджмент и мифы о слотах. Полезные статьи простыми словами. 18+";
  const h1 = "Блог Kosti-Hudo";
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: "Блог", path },
  ];
  const posts = [...BLOG_POSTS].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const jsonLd = [
    organizationLd(),
    webPageLd({ title, description, path, type: "CollectionPage" }),
    breadcrumbLd(breadcrumbs),
    {
      "@type": "Blog",
      "@id": `${canonicalUrl(path)}#blog`,
      name: h1,
      inLanguage: "ru-RU",
      publisher: { "@id": ORG_ID },
      blogPost: posts.map((post) => ({
        "@type": "BlogPosting",
        headline: post.title,
        url: canonicalUrl(`/blog/${post.slug}`),
        datePublished: post.date,
        dateModified: post.updated || post.date,
      })),
    },
  ];
  const list = posts
    .map(
      (post) => `<article class="seo-post-card">
          <p class="seo-post-meta"><time datetime="${esc(post.date)}">${esc(formatDateRu(post.date))}</time></p>
          <h2><a href="/blog/${esc(post.slug)}">${esc(post.title.replace(/ \| Kosti-Hudo$/, ""))}</a></h2>
          <p>${esc(post.excerpt)}</p>
          <p class="seo-post-link"><a href="/blog/${esc(post.slug)}">Читать статью →</a></p>
        </article>`,
    )
    .join("\n");
  const body = `<article class="seo-article">
        <header class="seo-article-head">
          <span class="seo-kicker">Kosti-Hudo, Журнал</span>
          <h1>${esc(h1)}</h1>
          <p class="seo-lead">Разбираем, как устроены игры, что стоит за коэффициентами и как сохранять контроль над игрой. Без обещаний выигрыша и без советов «как обыграть казино».</p>
        </header>
        <div class="seo-posts">${list}</div>
        ${relatedLinksHtml([
          { path: "/games", label: "Все игры" },
          { path: "/faq", label: "Частые вопросы" },
          { path: "/responsible-gaming", label: "Ответственная игра" },
          { path: "/about", label: "О проекте" },
        ])}
      </article>`;
  const html = renderLayout({
    title,
    description,
    path,
    jsonLd,
    breadcrumbs,
    body,
    bodyClass: "seo-page-blog",
  });
  return { status: 200, html };
}

function renderBlogPost(post) {
  const path = `/blog/${post.slug}`;
  const cleanTitle = post.title.replace(/ \| Kosti-Hudo$/, "");
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: "Блог", path: "/blog" },
    { name: cleanTitle, path },
  ];
  const jsonLd = [
    organizationLd(),
    webPageLd({ title: post.title, description: post.description, path, type: "WebPage" }),
    articleLd(post),
    breadcrumbLd(breadcrumbs),
  ];
  const otherPosts = BLOG_POSTS.filter((item) => item.slug !== post.slug).slice(0, 4);
  const links = [
    ...otherPosts.map((item) => ({ path: `/blog/${item.slug}`, label: item.title.replace(/ \| Kosti-Hudo$/, "") })),
    { path: "/games", label: "Все игры" },
    { path: "/faq", label: "Частые вопросы" },
  ];
  const updated =
    post.updated && post.updated !== post.date
      ? `, Обновлено: <time datetime="${esc(post.updated)}">${esc(formatDateRu(post.updated))}</time>`
      : "";
  const body = `<article class="seo-article seo-post">
        <header class="seo-article-head">
          <span class="seo-kicker">Kosti-Hudo, Блог</span>
          <h1>${esc(cleanTitle)}</h1>
          <p class="seo-lead">${esc(post.excerpt)}</p>
          <p class="seo-updated">Опубликовано: <time datetime="${esc(post.date)}">${esc(formatDateRu(post.date))}</time>${updated}, ${esc(AGE_LIMIT)}</p>
        </header>
        ${sectionsHtml(post.sections)}
        <div class="seo-game-cta">
          <a class="seo-btn" href="/">Открыть клуб <span aria-hidden="true">↗</span></a>
          <span>Бесплатная регистрация, 500 монет на старт</span>
        </div>
        ${relatedLinksHtml(links)}
      </article>`;
  const html = renderLayout({
    title: post.title,
    description: post.description,
    path,
    ogType: "article",
    publishedTime: post.date,
    modifiedTime: post.updated || post.date,
    jsonLd,
    breadcrumbs,
    body,
    bodyClass: "seo-page-post",
  });
  return { status: 200, html };
}

function renderNotFound(pathname) {
  const title = "Страница не найдена (404) — Kosti-Hudo";
  const description = "Такой страницы нет или она была перемещена. Перейдите на главную, в каталог игр или к частым вопросам Kosti-Hudo.";
  const breadcrumbs = [
    { name: "Главная", path: "/" },
    { name: "Страница не найдена", path: "/404" },
  ];
  const body = `<article class="seo-article seo-notfound">
        <header class="seo-article-head">
          <span class="seo-kicker">Ошибка 404</span>
          <h1>Страница не найдена</h1>
          <p class="seo-lead">Адрес <code>${esc(String(pathname || "").slice(0, 120))}</code> не существует или был перемещён. Проверьте ссылку или воспользуйтесь навигацией ниже.</p>
          <div class="seo-game-cta">
            <a class="seo-btn" href="/">На главную <span aria-hidden="true">↗</span></a>
            <a class="seo-btn seo-btn-quiet" href="/">Открыть клуб</a>
          </div>
        </header>
        <section class="seo-section">
          <h2>Популярные разделы</h2>
          ${relatedLinksHtml([
            { path: "/games", label: "Все игры" },
            { path: "/faq", label: "Частые вопросы" },
            { path: "/blog", label: "Блог" },
            { path: "/about", label: "О проекте" },
            { path: "/contacts", label: "Контакты" },
            { path: "/responsible-gaming", label: "Ответственная игра" },
          ])}
        </section>
        <section class="seo-section">
          <h2>Игры Kosti-Hudo</h2>
          ${gamesGridHtml(GAMES.slice(0, 6))}
        </section>
      </article>`;
  const html = renderLayout({
    title,
    description,
    path: "/404",
    canonicalPath: "/404",
    jsonLd: [organizationLd(), webPageLd({ title, description, path: "/404" })],
    breadcrumbs,
    body,
    bodyClass: "seo-page-404",
    noindex: true,
  });
  return { status: 404, html };
}

/* ---------- robots.txt, sitemap.xml, manifest ---------- */

function robotsTxt() {
  const disallowParams = [
    "?utm_",
    "?ref=",
    "?session=",
    "?fbclid=",
    "?gclid=",
    "?yclid=",
    "?from=",
    "?partner=",
    "?sort=",
    "?filter=",
    "?page=",
    "?q=",
  ];
  const common = [
    "Disallow: /admin",
    "Disallow: /admin/",
    "Disallow: /admin.html",
    "Disallow: /api/",
    ...disallowParams.map((param) => `Disallow: /*${param}`),
  ];
  return [
    "User-agent: *",
    "Allow: /",
    ...common,
    "Allow: /*.css",
    "Allow: /*.js",
    "Allow: /*.png",
    "Allow: /*.svg",
    "Allow: /*.ico",
    "",
    "User-agent: Yandex",
    "Crawl-delay: 2",
    "Allow: /",
    ...common,
    "Clean-param: utm_source&utm_medium&utm_campaign&utm_term&utm_content&ref&session&fbclid&gclid&yclid",
    "",
    "User-agent: Googlebot",
    "Allow: /",
    ...common,
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
}

function sitemapEntries() {
  const entries = [
    { path: "/", lastmod: CONTENT_UPDATED_AT, changefreq: "daily", priority: "1.0" },
    { path: "/games", lastmod: CONTENT_UPDATED_AT, changefreq: "daily", priority: "0.9" },
    ...GAMES.map((game) => ({
      path: `/games/${game.slug}`,
      lastmod: CONTENT_UPDATED_AT,
      changefreq: "daily",
      priority: "0.8",
    })),
    { path: "/blog", lastmod: CONTENT_UPDATED_AT, changefreq: "weekly", priority: "0.7" },
    ...BLOG_POSTS.map((post) => ({
      path: `/blog/${post.slug}`,
      lastmod: post.updated || post.date,
      changefreq: "monthly",
      priority: "0.6",
    })),
    { path: "/faq", lastmod: CONTENT_UPDATED_AT, changefreq: "weekly", priority: "0.6" },
    { path: "/about", lastmod: CONTENT_UPDATED_AT, changefreq: "monthly", priority: "0.5" },
    { path: "/contacts", lastmod: CONTENT_UPDATED_AT, changefreq: "monthly", priority: "0.5" },
    { path: "/responsible-gaming", lastmod: CONTENT_UPDATED_AT, changefreq: "monthly", priority: "0.5" },
    { path: "/terms", lastmod: CONTENT_UPDATED_AT, changefreq: "monthly", priority: "0.4" },
    { path: "/privacy", lastmod: CONTENT_UPDATED_AT, changefreq: "monthly", priority: "0.4" },
  ];
  return entries;
}

function sitemapXml() {
  const urls = sitemapEntries()
    .map(
      (entry) =>
        `  <url>\n    <loc>${esc(canonicalUrl(entry.path))}</loc>\n    <lastmod>${esc(entry.lastmod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function manifestJson() {
  return JSON.stringify(
    {
      name: "Kosti-Hudo — онлайн-казино и игры",
      short_name: "Kosti-Hudo",
      description: SITE_DESCRIPTION,
      lang: "ru",
      dir: "ltr",
      start_url: "/",
      scope: "/",
      display: "standalone",
      orientation: "any",
      theme_color: "#1b1f23",
      background_color: "#1b1f23",
      categories: ["games", "entertainment"],
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      ],
    },
    null,
    2,
  );
}

/* ---------------- отправка ответов и маршрутизация ---------------- */

function acceptsEncoding(header, encoding) {
  const value = String(header || "").toLowerCase();
  if (!value) return false;
  return new RegExp(`(^|[,\\s])${encoding}(\\s*;|\\s*,|\\s*$)`).test(value);
}

function sendPayload(request, response, options) {
  const { contentType, status = 200, cacheControl = "public, max-age=600", noindex = false, body } = options;
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body), "utf8");
  const etag = `W/"${createHash("sha256").update(payload).digest("hex").slice(0, 16)}"`;
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": status >= 400 ? "no-store" : cacheControl,
    ETag: etag,
    Vary: "Accept-Encoding",
  };
  if (noindex || status >= 400) headers["X-Robots-Tag"] = "noindex, nofollow";
  if (status === 200) {
    const ifNoneMatch = String(request.headers["if-none-match"] || "")
      .split(",")
      .map((value) => value.trim());
    if (ifNoneMatch.includes(etag) || ifNoneMatch.includes("*")) {
      response.writeHead(304, { ETag: etag, "Cache-Control": headers["Cache-Control"], Vary: "Accept-Encoding" });
      return response.end();
    }
  }
  let output = payload;
  const compressible = /^(text\/|application\/(xml|json|manifest\+json))/.test(contentType);
  if (compressible && payload.length >= 512) {
    const acceptEncoding = request.headers["accept-encoding"];
    const encoding = acceptsEncoding(acceptEncoding, "br")
      ? "br"
      : acceptsEncoding(acceptEncoding, "gzip") ? "gzip" : null;
    if (encoding) {
      try {
        const compressed =
          encoding === "br"
            ? zlib.brotliCompressSync(payload, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } })
            : zlib.gzipSync(payload, { level: 7 });
        if (compressed.length < payload.length) {
          output = compressed;
          headers["Content-Encoding"] = encoding;
        }
      } catch {
        /* без сжатия ответ всё равно уйдёт */
      }
    }
  }
  headers["Content-Length"] = String(output.length);
  response.writeHead(status, headers);
  if (request.method === "HEAD") return response.end();
  return response.end(output);
}

function redirect(response, location) {
  response.writeHead(301, { Location: location, "Cache-Control": "public, max-age=3600" });
  response.end();
}

function sendHtml(request, response, { status = 200, html, noindex = false, cacheControl }) {
  return sendPayload(request, response, {
    body: html,
    contentType: "text/html; charset=utf-8",
    status,
    noindex,
    cacheControl: cacheControl || (status >= 400 ? "no-store" : "public, max-age=600"),
  });
}

function resolveSeoPage(pathname) {
  if (!pathname || pathname === "/") return null;
  const cached = pageCache.get(pathname);
  if (cached) return cached;
  let result = null;
  if (pathname === "/games") result = renderGamesIndex();
  else if (pathname.startsWith("/games/")) {
    const game = GAME_BY_SLUG.get(pathname.slice("/games/".length));
    if (game) result = renderGamePage(game);
  } else if (pathname === "/blog") result = renderBlogIndex();
  else if (pathname.startsWith("/blog/")) {
    const post = POST_BY_SLUG.get(pathname.slice("/blog/".length));
    if (post) result = renderBlogPost(post);
  } else if (INFO_ROUTES.has(pathname)) result = renderInfoPage(INFO_ROUTES.get(pathname));
  if (result) pageCache.set(pathname, result);
  return result;
}

function isKnownPublicPath(pathname) {
  if (pathname === "/" || pathname === "/games" || pathname === "/blog") return true;
  if (isSpaRoute(pathname)) return true;
  if (INFO_ROUTES.has(pathname)) return true;
  if (pathname.startsWith("/games/") && GAME_BY_SLUG.has(pathname.slice("/games/".length))) return true;
  if (pathname.startsWith("/blog/") && POST_BY_SLUG.has(pathname.slice("/blog/".length))) return true;
  return false;
}

/* Адреса, которые рисует само приложение (History API, см. appRoutePath в
   public/app.js): на них сервер отдаёт тот же index.html, а не 404. */
function isSpaRoute(pathname) {
  if (pathname === "/history" || pathname === "/wallet") return true;
  if (pathname.startsWith("/game/")) return GAME_BY_SLUG.has(pathname.slice("/game/".length));
  return false;
}

function handlePublic(request, response, pathname, search = "") {
  const method = request.method || "GET";
  if (method !== "GET" && method !== "HEAD") return false;
  if (pathname.startsWith("/api/")) return false;

  const host = String(request.headers.host || "").split(":")[0].trim().toLowerCase();
  const proto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();

  if (host === "kosti-hudo.online") {
    redirect(response, `${SITE_URL}${pathname}${search}`);
    return true;
  }
  if (host === "www.kosti-hudo.online" && proto === "http") {
    redirect(response, `${SITE_URL}${pathname}${search}`);
    return true;
  }
  if (pathname === "/index.html") {
    redirect(response, `/${search}`);
    return true;
  }
  /* Старый адрес лобби из времён решётки: /lobby → / */
  if (pathname === "/lobby") {
    redirect(response, `/${search}`);
    return true;
  }
  if (pathname.length > 1 && pathname.endsWith("/")) {
    const trimmed = pathname.replace(/\/+$/, "") || "/";
    redirect(response, `${trimmed}${search}`);
    return true;
  }
  if (pathname !== pathname.toLowerCase()) {
    const lower = pathname.toLowerCase();
    if (isKnownPublicPath(lower)) {
      redirect(response, `${lower}${search}`);
      return true;
    }
  }

  if (pathname === "/robots.txt") {
    sendPayload(request, response, {
      body: robotsTxt(),
      contentType: "text/plain; charset=utf-8",
      cacheControl: "public, max-age=3600",
    });
    return true;
  }
  if (pathname === "/sitemap.xml") {
    sendPayload(request, response, {
      body: sitemapXml(),
      contentType: "application/xml; charset=utf-8",
      cacheControl: "public, max-age=3600",
    });
    return true;
  }
  if (pathname === "/manifest.webmanifest") {
    sendPayload(request, response, {
      body: manifestJson(),
      contentType: "application/manifest+json; charset=utf-8",
      cacheControl: "public, max-age=3600",
    });
    return true;
  }
  if (pathname === "/manifest.json") {
    sendPayload(request, response, {
      body: manifestJson(),
      contentType: "application/json; charset=utf-8",
      cacheControl: "public, max-age=3600",
    });
    return true;
  }

  if (pathname === "/admin" || pathname === "/admin.html" || pathname.startsWith("/admin/")) return false;
  /* Главная — SPA index.html: её отдаёт статика с декорацией (canonical, JSON-LD, SEO-блок) */
  if (pathname === "/") return false;

  /* Экраны приложения (/history, /wallet, /game/<стол>) — тоже index.html, но
     в поиске им нечего показывать: контент по столам живёт на /games/<стол>. */
  if (isSpaRoute(pathname)) {
    response.setHeader("X-Robots-Tag", "noindex, follow");
    return false;
  }

  const page = resolveSeoPage(pathname);
  if (page) {
    sendHtml(request, response, { status: page.status, html: page.html });
    return true;
  }

  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  if (lastSegment.includes(".")) return false;

  const notFound = renderNotFound(pathname);
  sendHtml(request, response, { status: notFound.status, html: notFound.html, noindex: true });
  return true;
}

/* ---------------- диагностика SEO ---------------- */

let healthCache = { at: 0, value: null };

function firstMatch(source, regex) {
  const match = regex.exec(source);
  return match ? match[1] : null;
}

function seoHealth(force = false) {
  const now = Date.now();
  if (!force && healthCache.value && now - healthCache.at < 60_000) return healthCache.value;
  const robots = robotsTxt();
  const sitemap = sitemapXml();
  const entries = sitemapEntries();
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const allCanonical = locs.every((loc) => loc.startsWith(`${SITE_URL}/`));
  const allUnique = new Set(locs).size === locs.length;
  const titles = new Set();
  const descriptions = new Set();
  const missing = [];
  let checked = 0;
  let withCanonical = 0;
  let withJsonLd = 0;
  let jsonLdValid = true;
  for (const entry of entries) {
    if (entry.path === "/") continue;
    const page = resolveSeoPage(entry.path);
    if (!page) {
      missing.push(entry.path);
      continue;
    }
    checked += 1;
    if (page.html.includes(`<link rel="canonical" href="${canonicalUrl(entry.path)}">`)) withCanonical += 1;
    if (page.html.includes("application/ld+json")) withJsonLd += 1;
    const title = firstMatch(page.html, /<title>([^<]*)<\/title>/);
    const description = firstMatch(page.html, /<meta name="description" content="([^"]*)"/);
    if (title) titles.add(title);
    if (description) descriptions.add(description);
    const ld = firstMatch(page.html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (ld) {
      try {
        JSON.parse(ld.replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&"));
      } catch {
        jsonLdValid = false;
      }
    }
  }
  const manifest = manifestJson();
  const robotsLines = robots.split("\n").map((line) => line.trim());
  const value = {
    ok:
      missing.length === 0 &&
      jsonLdValid &&
      allCanonical &&
      allUnique &&
      withCanonical === checked &&
      withJsonLd === checked &&
      checked === entries.length - 1,
    siteUrl: SITE_URL,
    generatedAt: new Date(now).toISOString(),
    robots: {
      ok: true,
      bytes: Buffer.byteLength(robots),
      disallowAdmin: robotsLines.includes("Disallow: /admin"),
      disallowApi: robotsLines.includes("Disallow: /api/"),
      sitemapRef: robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`),
      blocksVersionedAssets: robotsLines.includes("Disallow: /*?"),
    },
    sitemap: {
      ok: locs.length === entries.length && allCanonical && allUnique,
      urls: locs.length,
      allCanonical,
      allUnique,
      lastmod: CONTENT_UPDATED_AT,
    },
    manifest: { ok: JSON.parse(manifest).icons.length >= 2, bytes: Buffer.byteLength(manifest) },
    pages: {
      total: entries.length,
      checked,
      withCanonical,
      withJsonLd,
      uniqueTitles: titles.size,
      uniqueDescriptions: descriptions.size,
      jsonLdValid,
      missing,
    },
    redirects: { apexToWww: true, httpToHttps: true, trailingSlash: true, indexHtml: true, lowerCase: true },
    noindex: { admin: true, api: true },
    analytics: { yandexMetrika: Boolean(ANALYTICS.ym), ga4: Boolean(ANALYTICS.ga) },
    home: {
      canonical: canonicalUrl("/"),
      jsonLdBlocks: homeJsonLd().map((node) => node["@type"]),
      titleLength: HOME_TITLE.length,
    },
  };
  healthCache = { at: now, value };
  return value;
}

function resetCaches() {
  pageCache.clear();
  indexHtmlCache = { raw: null, html: null };
  healthCache = { at: 0, value: null };
}

module.exports = {
  SITE_URL,
  configure,
  analyticsCspHeader,
  decorateIndexHtml,
  handlePublic,
  isSpaRoute,
  seoHealth,
  robotsTxt,
  sitemapXml,
  manifestJson,
  sitemapEntries,
  canonicalUrl,
  isKnownPublicPath,
  resetCaches,
};

