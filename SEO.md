# Kosti-Hudo · техническое и контентное SEO

Документ описывает SEO-слой, добавленный в проект Kosti-Hudo, как его проверять и что осталось сделать вручную (вне кода).

## 1. Что добавлено

### Новые файлы

| Файл | Назначение |
| --- | --- |
| `lib/seo-content.js` | Единый источник SEO-контента: 12 игр (описания, правила, «как играть», советы, FAQ), страницы `faq`/`about`/`contacts`/`terms`/`privacy`/`responsible-gaming`, 6 статей блога, главный FAQ, шаги «Как начать играть», контакты, дата обновления контента. |
| `lib/seo.js` | Генераторы `robots.txt`, `sitemap.xml`, `manifest.webmanifest`/`manifest.json`; серверный HTML-рендер публичных страниц (title/description/canonical/OG/Twitter/JSON-LD/хлебные крошки); 301-редиректы; кастомная 404; `/api/seo-health`; опциональная аналитика (Метрика/GA4) и расширение CSP; декорация главной (SPA). |
| `public/seo.css` | Самодостаточные стили серверных страниц и SEO-блока внутри лобби (адаптив, фокус-стили, тач-цели ≥ 44 px). |
| `public/favicon.ico`, `public/favicon-32x32.png`, `public/apple-touch-icon.png`, `public/icon-192.png`, `public/icon-512.png`, `public/og-cover.png` | Иконки и OG-обложка 1200×630. |
| `scripts/generate-seo-assets.ps1` | Повторная генерация иконок и OG-обложки. |
| `scripts/seo-check.js` | Автопроверка SEO-слоя (157 проверок): статусы, canonical, уникальность title/description, JSON-LD, редиректы, 404, robots, sitemap, manifest, битые ссылки, сбалансированность HTML. |

### Изменённые файлы

| Файл | Что изменилось |
| --- | --- |
| `server.js` | Подключён `lib/seo.js`; SEO-маршруты обрабатываются до статики; `X-Robots-Tag: noindex, nofollow` для `/api/*` и `/admin*`; HSTS при `x-forwarded-proto: https`; MIME для `.ico`/`.xml`; `index.html` декорируется SEO-разметкой; `/api/seo-health` в списке GET-роутов; в логах 404 пишется фактический путь; CSP расширяется только при включённой аналитике. |
| `public/index.html` | Новые `<title>`/`description`; H1 с ключевым запросом; маркеры `<!-- seo:head -->`, `<!-- seo:lobby-section -->`, `<!-- seo:footer-links -->` (заполняются при отдаче из `lib/seo.js`); QR-картинке добавлены `loading="lazy" decoding="async" width height`. |

## 2. Маршруты

| URL | Статус | Описание |
| --- | --- | --- |
| `/` | 200 | SPA-лобби + SEO-блок (о клубе, 12 игр, «Как начать играть», FAQ), JSON-LD: Organization, WebSite, WebPage, ItemList, FAQPage, HowTo. |
| `/games` | 200 | Каталог игр, CollectionPage + ItemList + BreadcrumbList. |
| `/games/:slug` | 200 (12 шт.) | Страница игры: описание, правила, «как играть», советы, FAQ, другие игры; VideoGame + FAQPage + BreadcrumbList. |
| `/blog`, `/blog/:slug` | 200 (1 + 6) | Блог и статьи: Blog/BlogPosting + BreadcrumbList, даты публикации/обновления. |
| `/faq`, `/about`, `/contacts`, `/terms`, `/privacy`, `/responsible-gaming` | 200 | Информационные страницы; FAQPage на `/faq`, дата обновления, перелинковка. |
| `/robots.txt` | 200 `text/plain` | Allow, запрет `/admin`, `/api/`, параметров `utm/ref/session/...`; `Crawl-delay: 2` и `Clean-param` для Яндекса; `Sitemap`. Не блокирует CSS/JS. |
| `/sitemap.xml` | 200 `application/xml` | 27 канонических URL (`https://www.kosti-hudo.online/...`), `lastmod`, `changefreq`, `priority`. |
| `/manifest.webmanifest`, `/manifest.json` | 200 | PWA-манифест, иконки 192 и 512. |
| `/api/seo-health` | 200 JSON | Диагностика SEO-слоя (без чувствительных данных). |
| любые несуществующие пути | 404 | Кастомная HTML-страница с `meta robots noindex`, `X-Robots-Tag: noindex`, ссылками на разделы. |
| `/admin`, `/admin.html`, `/api/*` | как раньше | `X-Robots-Tag: noindex, nofollow` + `Disallow` в robots.txt. |

### Редиректы (301, только GET/HEAD)

- `Host: kosti-hudo.online` → `https://www.kosti-hudo.online/<path>?<query>` (если apex-домен снова направить на сервис; сейчас в Railway используется только `www`).
- `Host: www.kosti-hudo.online` + `x-forwarded-proto: http` → `https://www.kosti-hudo.online/<path>`.
- `/index.html` → `/`.
- Трейлинг-слэш: `/games/` → `/games`, `/faq/?utm_source=x` → `/faq?utm_source=x`.
- Регистр: `/FAQ` → `/faq`, `/Games/Crash` → `/games/crash` (только для известных публичных путей).
- Параметры `utm_*`, `ref`, `session` и др. не редиректятся: страница отдаётся 200 с canonical без параметров, а для ботов параметры закрыты в `robots.txt`.

## 3. Переменные окружения (все опциональны)

| Переменная | Значение по умолчанию | Назначение |
| --- | --- | --- |
| `SITE_URL` | `https://www.kosti-hudo.online` | Базовый URL для canonical, sitemap, OG. |
| `SEO_CONTACT_EMAIL` | `support@kosti-hudo.online` | Email в Organization/контактах/политике. |
| `SEO_CONTACT_TELEGRAM` | пусто | Ссылка на Telegram (добавляется в контакты и `sameAs`). |
| `YANDEX_METRIKA_ID` | выключено | Номер счётчика Метрики (5–12 цифр) — подключает счётчик и расширяет CSP. |
| `GA4_ID` | выключено | Идентификатор GA4 (`G-XXXXXXX`) — подключает gtag и расширяет CSP. |

Счётчики по умолчанию **выключены**: без переменных CSP остаётся строгим (`script-src 'self'`), сторонние скрипты не загружаются.

## 4. Как проверять

```powershell
# локально (сервер запущен на 127.0.0.1:3100 или 3000)
node scripts\seo-check.js http://127.0.0.1:3000

# продакшен
node scripts\seo-check.js https://www.kosti-hudo.online

# быстрая диагностика на сервере
curl https://www.kosti-hudo.online/api/seo-health
```

Скрипт `seo-check.js` возвращает код 0, только если все проверки прошли. Он не изменяет данные и безопасен для продакшена.

## 5. Что осталось сделать вручную (кодом не решается)

1. **Google Search Console**: подтвердить домен `www.kosti-hudo.online`, отправить `https://www.kosti-hudo.online/sitemap.xml`, запросить индексацию главной и ключевых страниц (`/games`, `/faq`, `/blog`).
2. **Яндекс.Вебмастер**: подтвердить домен, добавить sitemap, проверить «Информация о сайте» (регион, тематика), проверить Clean-param в разделе «Индексирование».
3. **Проверка структурированных данных**: Rich Results Test / Яндекс.Вебмастер «Валидатор микроразметки» для `/`, `/games/crash`, `/faq`, `/blog/chto-takoe-rtp`.
4. **Почтовый ящик** `support@kosti-hudo.online` (или другой из `SEO_CONTACT_EMAIL`): создать и настроить пересылку — адрес указан на страницах «Контакты», «Политика», в Organization.
5. **Юридические тексты** (`/terms`, `/privacy`, `/responsible-gaming`): шаблоны корректны по смыслу, но их стоит проверить у юриста и дополнить реальными реквизитами/лицензией (если появятся). На сайте честно указано, что игорная лицензия не заявляется.
6. **Аналитика**: при желании задать `YANDEX_METRIKA_ID` / `GA4_ID` в переменных Railway. CSP расширится автоматически.
7. **OG-обложка**: проверить превью ссылок в Telegram/VK после деплоя (кэш соцсетей может держать старую картинку).
8. **PageSpeed Insights**: проверить Core Web Vitals после деплоя (Railway отдаёт HTTP/2 и сжатие; `seo.css` и статика кэшируются).
9. **APEX-домен**: если понадобится `kosti-hudo.online` (без `www`), его нужно снова добавить в Railway (лимит текущего плана — 1 домен на сервис) и направить A/CNAME на сервис; редирект apex → www в коде уже готов.
10. **Минификация JS/CSS** не выполнялась: `app.js` (~270 КБ) и 12 CSS-файлов отдаются как есть (с brotli/gzip, ETag и content-hash `?v=`). Минификация без сборщика рискованна для SPA — при желании можно внедрить позже отдельным шагом.

## 6. Ограничения и осознанные решения

- **Нет фейковых отзывов и рейтингов**: `aggregateRating` и `Review` не добавлялись — реальных отзывов нет, а поисковики наказывают за разметку несуществующих.
- **SearchAction не добавлен**: на сайте нет полноценного поиска по контенту.
- **Язык**: сайт на русском (`lang="ru"`, `inLanguage: "ru-RU"`), `hreflang` не нужен. Переключатель RU/EN в SPA меняет только интерфейс и `<title>`/`description` главной; серверные SEO-страницы — на русском.
- **Форма обратной связи**: отдельного бэкенда формы нет; на `/contacts` указаны чат поддержки в клубе, email и (опционально) Telegram. Для полноценной формы нужен почтовый сервис/бэкенд.
- **SPA-страницы** (`/`, `/history`, `/wallet`, `/game/:slug`) отдают тот же `index.html` (сервер распознаёт маршрут и не отдаёт 404), но закрыты `X-Robots-Tag: noindex, follow` — для SEO используются серверные `/games/:slug` и информационные страницы; кнопки «Играть» ведут в SPA. Старые адреса с решёткой (`/#/game/mines`) перенаправляются на обычный путь на клиенте, `/lobby` — 301 на `/`.
- **Главная**: в DOM SPA есть несколько `<h1>` в скрытых view (лобби, игра, история, кошелёк), видимый H1 — один (лобби). Это не ломает индексацию, но при желании можно понизить скрытые заголовки до `<h2>` с правкой CSS.
- **`data/` не изменялась**: тесты выполнялись на копии данных во временной папке.

## 7. История изменений (SEO-слой)

- 2026-12-16 — добавлен SEO-слой (robots, sitemap, manifest, 12 страниц игр, 6 статей блога, 6 информационных страниц, 404, `/api/seo-health`, иконки, OG-обложка, автопроверка `scripts/seo-check.js`). Проверки: **157 PASS / 0 FAIL** на локальном запуске.

