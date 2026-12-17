(function exposePhoneCountries(root, createCountries) {
  const phoneCountries = createCountries();
  if (typeof module !== "undefined" && module.exports) module.exports = phoneCountries;
  if (root) root.PhoneCountries = phoneCountries;
}(typeof globalThis === "undefined" ? null : globalThis, () => {
  const countries = [
    ["RU", "Россия", "🇷🇺", "+7", 10, 10, "0"],
    ["US", "США", "🇺🇸", "+1", 10, 10],
    ["CA", "Канада", "🇨🇦", "+1", 10, 10],
    ["GB", "Великобритания", "🇬🇧", "+44", 10, 10, "0"],
    ["DE", "Германия", "🇩🇪", "+49", 5, 11, "0"],
    ["FR", "Франция", "🇫🇷", "+33", 9, 9, "0"],
    ["IT", "Италия", "🇮🇹", "+39", 9, 10],
    ["ES", "Испания", "🇪🇸", "+34", 9, 9],
    ["PT", "Португалия", "🇵🇹", "+351", 9, 9],
    ["NL", "Нидерланды", "🇳🇱", "+31", 9, 9, "0"],
    ["BE", "Бельгия", "🇧🇪", "+32", 9, 9, "0"],
    ["CH", "Швейцария", "🇨🇭", "+41", 9, 9, "0"],
    ["AT", "Австрия", "🇦🇹", "+43", 7, 13, "0"],
    ["IE", "Ирландия", "🇮🇪", "+353", 9, 9, "0"],
    ["PL", "Польша", "🇵🇱", "+48", 9, 9],
    ["CZ", "Чехия", "🇨🇿", "+420", 9, 9],
    ["SE", "Швеция", "🇸🇪", "+46", 7, 10, "0"],
    ["NO", "Норвегия", "🇳🇴", "+47", 8, 8],
    ["DK", "Дания", "🇩🇰", "+45", 8, 8],
    ["FI", "Финляндия", "🇫🇮", "+358", 7, 10, "0"],
    ["IS", "Исландия", "🇮🇸", "+354", 7, 9],
    ["UA", "Украина", "🇺🇦", "+380", 9, 9, "0"],
    ["BY", "Беларусь", "🇧🇾", "+375", 9, 9, "0"],
    ["KZ", "Казахстан", "🇰🇿", "+7", 10, 10, "8"],
    ["UZ", "Узбекистан", "🇺🇿", "+998", 9, 9],
    ["GE", "Грузия", "🇬🇪", "+995", 9, 9, "0"],
    ["AM", "Армения", "🇦🇲", "+374", 8, 8, "0"],
    ["AZ", "Азербайджан", "🇦🇿", "+994", 9, 9, "0"],
    ["TR", "Турция", "🇹🇷", "+90", 10, 10, "0"],
    ["IL", "Израиль", "🇮🇱", "+972", 8, 9, "0"],
    ["AE", "ОАЭ", "🇦🇪", "+971", 9, 9, "0"],
    ["IN", "Индия", "🇮🇳", "+91", 10, 10],
    ["PK", "Пакистан", "🇵🇰", "+92", 10, 10, "0"],
    ["BD", "Бангладеш", "🇧🇩", "+880", 10, 10, "0"],
    ["CN", "Китай", "🇨🇳", "+86", 11, 11, "0"],
    ["JP", "Япония", "🇯🇵", "+81", 9, 10, "0"],
    ["KR", "Южная Корея", "🇰🇷", "+82", 9, 10, "0"],
    ["SG", "Сингапур", "🇸🇬", "+65", 8, 8],
    ["TH", "Таиланд", "🇹🇭", "+66", 9, 9, "0"],
    ["VN", "Вьетнам", "🇻🇳", "+84", 9, 10, "0"],
    ["ID", "Индонезия", "🇮🇩", "+62", 9, 12, "0"],
    ["MY", "Малайзия", "🇲🇾", "+60", 8, 10, "0"],
    ["PH", "Филиппины", "🇵🇭", "+63", 10, 10, "0"],
    ["AU", "Австралия", "🇦🇺", "+61", 9, 9, "0"],
    ["NZ", "Новая Зеландия", "🇳🇿", "+64", 8, 10, "0"],
    ["BR", "Бразилия", "🇧🇷", "+55", 10, 11],
    ["MX", "Мексика", "🇲🇽", "+52", 10, 10],
    ["AR", "Аргентина", "🇦🇷", "+54", 10, 10, "0"],
    ["CL", "Чили", "🇨🇱", "+56", 9, 9],
    ["CO", "Колумбия", "🇨🇴", "+57", 10, 10],
    ["ZA", "ЮАР", "🇿🇦", "+27", 9, 9, "0"],
    ["NG", "Нигерия", "🇳🇬", "+234", 10, 10, "0"],
    ["EG", "Египет", "🇪🇬", "+20", 10, 10, "0"],
    ["MA", "Марокко", "🇲🇦", "+212", 9, 9, "0"],
    ["KE", "Кения", "🇰🇪", "+254", 9, 9, "0"],
    ["GH", "Гана", "🇬🇭", "+233", 9, 9, "0"],
  ].map(([iso, name, flag, dialCode, minDigits, maxDigits, trunkPrefix = ""]) => Object.freeze({
    iso,
    name,
    flag,
    dialCode,
    minDigits,
    maxDigits,
    trunkPrefix,
  }));
  const countryByIso = new Map(countries.map((country) => [country.iso, country]));

  function getCountry(iso) {
    return countryByIso.get(String(iso || "").toUpperCase()) || null;
  }

  function formatLength(country) {
    return country.minDigits === country.maxDigits
      ? `${country.maxDigits}`
      : `${country.minDigits}–${country.maxDigits}`;
  }

  function normalizeNationalPhone(iso, input) {
    const country = getCountry(iso);
    if (!country) throw new Error("Выбери страну из списка.");
    if (typeof input !== "string" || !/^\d+$/.test(input)) {
      throw new Error("Номер телефона должен содержать только цифры.");
    }

    let nationalNumber = input;
    if (country.trunkPrefix && nationalNumber.startsWith(country.trunkPrefix)) {
      const withoutTrunk = nationalNumber.slice(country.trunkPrefix.length);
      if (withoutTrunk.length >= country.minDigits && withoutTrunk.length <= country.maxDigits) {
        nationalNumber = withoutTrunk;
      }
    }

    if (nationalNumber.length < country.minDigits || nationalNumber.length > country.maxDigits) {
      throw new Error(`Для страны «${country.name}» введи ${formatLength(country)} цифр без кода страны.`);
    }

    const fullNumber = `${country.dialCode}${nationalNumber}`;
    if (fullNumber.length > 16) throw new Error("Номер телефона слишком длинный.");
    return fullNumber;
  }

  return Object.freeze({
    countries: Object.freeze(countries),
    getCountry,
    normalizeNationalPhone,
  });
}));
