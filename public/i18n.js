/* =========================================================
   Lumi · локализация интерфейса (RU / EN).
   Работает без сборщика: подключается до app.js.
   Статические узлы переводятся через data-en* атрибуты,
   динамические строки — через LumiI18n.t("русский", "english").
   ========================================================= */
(function () {
  const STORAGE_KEY = "lumi-lang-v1";
  const SUPPORTED = ["ru", "en"];
  const listeners = new Set();
  const LOCALES = { ru: "ru-RU", en: "en-US" };

  function readStored() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED.includes(stored) ? stored : "ru";
    } catch {
      return "ru";
    }
  }

  let lang = readStored();

  function t(ru, en) {
    if (lang === "en") return typeof en === "string" ? en : ru;
    return ru;
  }

  /* Сохраняем исходную русскую разметку, чтобы вернуться назад без перезагрузки. */
  const originals = new WeakMap();

  const ATTRIBUTES = [
    ["data-en", "innerHTML"],
    ["data-en-html", "innerHTML"],
    ["data-en-aria", "aria-label"],
    ["data-en-title", "title"],
    ["data-en-ph", "placeholder"],
    ["data-en-alt", "alt"],
  ];

  function applyNode(node) {
    for (const [source, target] of ATTRIBUTES) {
      if (!node.hasAttribute || !node.hasAttribute(source)) continue;
      let store = originals.get(node);
      if (!store) {
        store = {};
        originals.set(node, store);
      }
      const key = `${source}:${target}`;
      if (!(key in store)) {
        store[key] = target === "innerHTML" ? node.innerHTML : node.getAttribute(target) || "";
      }
      const translated = node.getAttribute(source);
      if (lang === "en") {
        if (target === "innerHTML") node.innerHTML = translated;
        else node.setAttribute(target, translated);
      } else if (target === "innerHTML") {
        node.innerHTML = store[key];
      } else if (store[key]) {
        node.setAttribute(target, store[key]);
      } else {
        node.removeAttribute(target);
      }
    }
  }

  /* Фразы внутри игровых «приборов»: переводятся обходом текстовых узлов.
     Ключ — точный текст из разметки доски. */
  const PHRASES = {
    "ТЕКУЩИЙ ПОЛЁТ": "CURRENT FLIGHT",
    "ЖИВОЙ КОЭФФИЦИЕНТ · АВТО-КЭШАУТ ДО КРАША": "LIVE MULTIPLIER · AUTO CASH-OUT BEFORE CRASH",
    "ПИК": "PEAK",
    "ЦЕЛЬ": "TARGET",
    "В РАУНДЕ": "IN ROUND",
    "ПРИЁМ СТАВОК · ЖДЁМ СТАРТ": "BETS OPEN · WAITING FOR START",
    "История заполнится после первого краша": "History fills after the first crash",
    "ПОСЛЕДНИЕ РАУНДЫ": "LATEST ROUNDS",
    "МЕХАНИЧЕСКИЙ АВТОМАТ · 3 БАРАБАНА": "MECHANICAL SLOT · 3 REELS",
    "ЛИНИЯ": "LINE",
    "МАКС": "MAX",
    "Готово к запуску": "Ready to spin",
    "Любая пара": "Any pair",
    "Возврат": "Return",
    "ПОСЛЕДНИЙ РЕЗУЛЬТАТ": "LAST RESULT",
    "ОЖИДАНИЕ": "WAITING",
    "Брось ставку и крути": "Place a bet and spin",
    "ИСТОРИЯ": "HISTORY",
    "ПОКА ПУСТО": "EMPTY FOR NOW",
    "КРАСНОЕ · 18 ЧИСЕЛ": "RED · 18 NUMBERS",
    "ЧЁРНОЕ · 18 ЧИСЕЛ": "BLACK · 18 NUMBERS",
    "ЗЕРО · 1 ЧИСЛО": "ZERO · 1 NUMBER",
    "Выплата 1:1 на цвет и чётность. Точное число платит 35:1. Зеро забирает внешние ставки.": "Payout 1:1 on colour and parity. An exact number pays 35:1. Zero takes outside bets.",
    "BLACKJACK ПЛАТИТ 3 : 2": "BLACKJACK PAYS 3 : 2",
    "6 КОЛОД · ДИЛЕР СТОИТ НА 17": "6 DECKS · DEALER STANDS ON 17",
    "ДИЛЕР": "DEALER",
    "ТВОИ КАРТЫ": "YOUR CARDS",
    "Остановиться": "Stand",
    "СТАВКА": "BET",
    "ВЫПЛАТА 3:2": "PAYOUT 3:2",
    "ШПАРГАЛКА": "CHEAT SHEET",
    "по номиналу": "face value",
    "10 очков": "10 points",
    "1 или 11": "1 or 11",
    "Натуральный блэкджек платит 3:2. При равенстве ставка возвращается.": "A natural blackjack pays 3:2. On a tie the stake is returned.",
    "PLINKO · ДОСКА ГАЛЬТОНА": "PLINKO · GALTON BOARD",
    "КЛИК ПО ДОСКЕ ЗАДАЁТ СТАРТ": "CLICK THE BOARD TO SET THE START",
    "Нажми на доску, чтобы выбрать стартовую точку. Каждый отскок определяется отдельно.": "Click the board to choose a starting point. Every bounce is decided separately.",
    "LIMBO · ЦЕЛЕВОЙ ПОРОГ": "LIMBO · TARGET THRESHOLD",
    "СЛУЧАЙНЫЙ РЕЗУЛЬТАТ": "RANDOM RESULT",
    "ОЖИДАЕТ СТАРТА": "WAITING FOR START",
    "Достигни или превзойди цель, чтобы получить выплату": "Reach or beat the target to get paid",
    "A → K · ОДИНАКОВАЯ КАРТА ВОЗВРАЩАЕТ СТАВКУ": "A → K · AN EQUAL CARD RETURNS THE STAKE",
    "ОТКРЫТАЯ КАРТА": "OPEN CARD",
    "ТЕКУЩАЯ": "CURRENT",
    "СЛЕДУЮЩАЯ": "NEXT",
    "СКРЫТА": "HIDDEN",
    "KENO · РОЗЫГРЫШ": "KENO · DRAW",
    "ТАБЛИЦА ВЫПЛАТ": "PAYOUT TABLE",
    "МНОЖИТЕЛЬ К СТАВКЕ": "MULTIPLIER TO STAKE",
    "5 РАЗНЫХ ЧИСЕЛ В РОЗЫГРЫШЕ": "5 DIFFERENT NUMBERS IN THE DRAW",
    "ОТМЕТЬ ЧИСЛА И ЗАПУСТИ РОЗЫГРЫШ": "MARK NUMBERS AND START THE DRAW",
    "CRAPS · 3 КУБИКА": "CRAPS · 3 DICE",
    "СУММА БРОСКА": "ROLL TOTAL",
    "ТРИ ОБЪЁМНЫХ КУБИКА · ПОРОГ 10": "THREE 3D DICE · THRESHOLD 10",
    "СОВПАДЕНИЕ ПЛАТИТ 1,98×": "A MATCH PAYS 1.98×",
    "ОРЁЛ": "HEADS",
    "РЕШКА": "TAILS",
    "ОРЁЛ ИЛИ РЕШКА": "HEADS OR TAILS",
    "МОНЕТА · ОДИН БРОСОК": "COIN · ONE TOSS",
    "ЗОЛОТОЙ ПРИИСК": "GOLD MINE",
    "Открыть случайную клетку": "Open a random cell",
    "Сначала открой клетку": "Open a cell first",
    "ЛЕСТНИЦА ВЫПЛАТ": "PAYOUT LADDER",
    "ХОД": "STEP",
    "МНОЖИТЕЛЬ": "MULTIPLIER",
    "ВЫПЛАТА": "PAYOUT",
    "ТРАНСЛЯЦИЯ": "LIVE FEED",
    "Ставки игроков": "Player stakes",
    "АКТИВНЫЕ РАУНДЫ И НЕДАВНИЕ РЕЗУЛЬТАТЫ": "ACTIVE ROUNDS AND RECENT RESULTS",
    "TOWER · 8 ЭТАЖЕЙ": "TOWER · 8 FLOORS",
    "2 ПЛИТКИ · ЛОВУШКА НА КАЖДОМ ЭТАЖЕ": "2 TILES · A TRAP ON EVERY FLOOR",
    "ВЫБЕРИ ОДНУ ИЗ ДВУХ ПЛИТОК": "CHOOSE ONE OF TWO TILES",
    "Случайная плитка на этаже": "Random tile on the floor",
    "Случайная плитка": "Random tile",
    "МНОЖИТЕЛЬ ЗА ЭТАЖ": "MULTIPLIER PER FLOOR",
    "Сначала открой безопасную плитку": "Open a safe tile first",
    "Начни раунд и сам выбирай плитку на каждом этаже.": "Start a round and pick a tile on every floor yourself.",
    "Игрок": "Player",
    "Игра": "Game",
    "ИГРОК": "PLAYER",
    "В ИГРЕ": "IN PLAY",
    "МИНА": "MINE",
    "ВЫИГРЫШ": "WIN",
    "ЗАБРАЛ": "CASHED OUT",
    "РАУНД": "ROUND",
    "ПОТЕНЦИАЛ": "POTENTIAL",
    "ПРОИГРАНО": "LOST",
    "ПОКА НЕТ УЧАСТНИКОВ": "NO PLAYERS YET",
    "ОЖИДАЕТ РЕШЕНИЯ": "AWAITING DECISION",
    "ЗАЧИСЛЕНО": "CREDITED",
    "ОДОБРЕНО": "APPROVED",
    "ОТКЛОНЕНО": "REJECTED",
    "Мои ставки": "My bets",
    "Личный журнал · только твои ставки": "Personal log · your bets only",
    "Крути колесо — ставка появится здесь": "Spin the wheel — your bet lands here",
    "Запусти барабаны — спин появится здесь": "Start the reels — your spin lands here",
    "Войди, чтобы видеть свои ставки": "Sign in to see your bets",
  };

  function translatePhrase(text) {
    const key = text.trim();
    if (!key) return text;
    const hit = PHRASES[key];
    return hit === undefined ? text : text.replace(key, hit);
  }

  /* Перевод уже отрисованных узлов (игровые доски, динамические подписи). */
  function localizeTree(root) {
    if (!root || lang !== "en") return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (node.parentElement && node.parentElement.closest("script, style")) continue;
      node.nodeValue = translatePhrase(node.nodeValue);
    }
    root.querySelectorAll("[aria-label], [title], [placeholder]").forEach((element) => {
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        if (!element.hasAttribute(attribute)) continue;
        const value = element.getAttribute(attribute);
        const translated = translatePhrase(value);
        if (translated !== value) element.setAttribute(attribute, translated);
      }
    });
  }

  function applyStatic(root) {
    const scope = root && root.querySelectorAll ? root : document;
    if (scope !== document && scope.hasAttribute && scope.hasAttribute("data-en")) applyNode(scope);
    scope.querySelectorAll("[data-en], [data-en-html], [data-en-aria], [data-en-title], [data-en-ph], [data-en-alt]").forEach(applyNode);
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-lang]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
    });
    const title = document.querySelector("title[data-en]");
    if (title) applyNode(title);
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      const ruDescription = description.dataset.ruContent || description.getAttribute("content");
      description.dataset.ruContent = ruDescription;
      if (lang === "en") {
        description.setAttribute("content", description.dataset.enContent || ruDescription);
      } else {
        description.setAttribute("content", ruDescription);
      }
    }
  }

  function setLang(next, { silent = false } = {}) {
    const normalized = SUPPORTED.includes(next) ? next : "ru";
    if (normalized === lang) {
      applyStatic();
      return lang;
    }
    lang = normalized;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* приватный режим — язык просто не сохранится */
    }
    applyStatic();
    if (!silent) listeners.forEach((listener) => listener(lang));
    return lang;
  }

  function onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /* Числа и деньги: в русской версии — запятая, в английской — точка. */
  function formatNumber(value, digits = 2) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    const fraction = Number.isInteger(number) && digits === 0 ? 0 : digits;
    return number.toLocaleString(LOCALES[lang], {
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
    });
  }

  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-lang]") : null;
    if (!button) return;
    setLang(button.dataset.lang);
  });

  applyStatic();

  window.LumiI18n = {
    get lang() {
      return lang;
    },
    get locale() {
      return LOCALES[lang];
    },
    get isEnglish() {
      return lang === "en";
    },
    t,
    setLang,
    onChange,
    applyStatic,
    localizeTree,
    formatNumber,
  };
})();
