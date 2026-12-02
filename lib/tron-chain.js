const crypto = require("node:crypto");
const { HttpError } = require("./http-error");

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map([...BASE58_ALPHABET].map((character, index) => [character, BigInt(index)]));

function decodeBase58(value) {
  let number = 0n;
  for (const character of value) {
    const digit = BASE58_INDEX.get(character);
  if (digit === undefined) throw new Error("Invalid Base58 character.");
    number = number * 58n + digit;
  }
  const bytes = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 0xffn));
    number >>= 8n;
  }
  for (const character of value) {
    if (character !== "1") break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

function isValidTronAddress(address) {
  if (typeof address !== "string" || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return false;
  try {
    const decoded = decodeBase58(address);
    if (decoded.length !== 25 || decoded[0] !== 0x41) return false;
    const payload = decoded.subarray(0, 21);
    const checksum = crypto.createHash("sha256")
      .update(crypto.createHash("sha256").update(payload).digest())
      .digest()
      .subarray(0, 4);
    return crypto.timingSafeEqual(checksum, decoded.subarray(21));
  } catch {
    return false;
  }
}

function parseUsdtMicro(value, { maxDecimals = 6, minimumMicro = 1n } = {}) {
  const text = String(value ?? "").trim();
  const match = text.match(/^(0|[1-9]\d*)(?:\.(\d+))?$/);
  if (!match || (match[2]?.length || 0) > maxDecimals) {
    throw new HttpError(400, `Укажи сумму USDT с точностью не более ${maxDecimals} знаков после запятой.`);
  }
  const fraction = (match[2] || "").padEnd(6, "0");
  const micro = BigInt(match[1]) * 1_000_000n + BigInt(fraction || "0");
  if (micro < minimumMicro || micro > 100_000_000_000n) {
    throw new HttpError(400, "Сумма должна быть больше нуля и не превышать 100 000 USDT.");
  }
  return micro;
}

function formatUsdtMicro(value) {
  const micro = BigInt(value);
  const whole = micro / 1_000_000n;
  const fraction = String(micro % 1_000_000n).padStart(6, "0");
  return `${whole}.${fraction}`;
}

function createDepositQuote(amountMicro, pendingAmounts = [], suffixFactory = () => crypto.randomInt(1, 10_000)) {
  const occupied = new Set(pendingAmounts.map((value) => String(value)));
  const requested = BigInt(amountMicro);
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const amount = requested + BigInt(suffixFactory());
    if (!occupied.has(String(amount))) return amount;
  }
  throw new Error("Не удалось создать уникальную сумму. Попробуй позже.");
}

function normalizeTransfer(record, receiveAddress, contractAddress) {
  if (!record || record.type !== "Transfer"
    || String(record.to || "").toLowerCase() !== receiveAddress.toLowerCase()
    || String(record.token_info?.address || "").toLowerCase() !== contractAddress.toLowerCase()
    || record.token_info?.symbol !== "USDT"
    || record.token_info?.decimals !== 6
    || !/^\d+$/.test(String(record.value || ""))
    || !/^[a-fA-F0-9]{64}$/.test(String(record.transaction_id || ""))) {
    return null;
  }
  return {
    transactionId: record.transaction_id.toLowerCase(),
    from: record.from,
    to: record.to,
    amountMicro: BigInt(record.value),
    timestamp: Number(record.block_timestamp),
  };
}

function createTronGridClient({
  baseUrl = "https://api.trongrid.io",
  apiKey = "",
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("Fetch is not available in this Node.js runtime.");
  const endpoint = baseUrl.replace(/\/+$/, "");

  async function request(url, options = {}) {
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    if (apiKey) headers["TRON-PRO-API-KEY"] = apiKey;
    const response = await fetchImpl(url, {
      ...options,
      headers,
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`TronGrid request failed with HTTP ${response.status}.`);
    const data = await response.json();
    if (data.success === false) throw new Error(`TronGrid API error: ${data.error || "unknown error"}`);
    return data;
  }

  async function listIncomingTransfers({ address, contractAddress, minTimestamp }) {
    const transfers = [];
    let fingerprint = "";
    do {
      const url = new URL(`${endpoint}/v1/accounts/${encodeURIComponent(address)}/transactions/trc20`);
      url.searchParams.set("only_confirmed", "true");
      url.searchParams.set("only_to", "true");
      url.searchParams.set("limit", "200");
      url.searchParams.set("order_by", "block_timestamp,asc");
      url.searchParams.set("contract_address", contractAddress);
      if (minTimestamp) url.searchParams.set("min_timestamp", String(minTimestamp));
      if (fingerprint) url.searchParams.set("fingerprint", fingerprint);
      const result = await request(url);
      if (!Array.isArray(result.data)) throw new Error("Unexpected TronGrid transaction response.");
      transfers.push(...result.data);
      fingerprint = result.meta?.fingerprint || "";
    } while (fingerprint);
    return transfers;
  }

  async function getLatestBlockNumber() {
    const result = await request(`${endpoint}/wallet/getnowblock`, { method: "POST" });
    const number = result.block_header?.raw_data?.number;
    if (!Number.isSafeInteger(number) || number < 0) throw new Error("TronGrid returned an invalid latest block.");
    return number;
  }

  async function getConfirmedTransactionInfo(transactionId) {
    const result = await request(`${endpoint}/walletsolidity/gettransactioninfobyid`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: transactionId }),
    });
    if (!Number.isSafeInteger(result.blockNumber) || result.receipt?.result !== "SUCCESS") return null;
    return { blockNumber: result.blockNumber };
  }

  return { listIncomingTransfers, getLatestBlockNumber, getConfirmedTransactionInfo };
}

module.exports = {
  createDepositQuote,
  createTronGridClient,
  formatUsdtMicro,
  isValidTronAddress,
  normalizeTransfer,
  parseUsdtMicro,
};
