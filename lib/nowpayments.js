const crypto = require("node:crypto");

const LIVE_API_HOST = "api.nowpayments.io";
const SANDBOX_API_HOST = "api-sandbox.nowpayments.io";
const CHECKOUT_HOSTS = new Set(["nowpayments.io", "www.nowpayments.io"]);

function sortedJson(value) {
  function sort(valueToSort) {
    if (Array.isArray(valueToSort)) return valueToSort.map(sort);
    if (valueToSort && typeof valueToSort === "object") {
      return Object.fromEntries(
        Object.keys(valueToSort).sort().map((key) => [key, sort(valueToSort[key])]),
      );
    }
    return valueToSort;
  }
  return JSON.stringify(sort(value));
}

function verifyIpnSignature(payload, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^[a-fA-F0-9]{128}$/.test(signature)) return false;
  const expected = crypto.createHmac("sha512", secret).update(sortedJson(payload)).digest();
  const actual = Buffer.from(signature, "hex");
  return crypto.timingSafeEqual(expected, actual);
}

function createNowPaymentsClient({
  apiKey,
  baseUrl = `https://${LIVE_API_HOST}`,
  email = "",
  password = "",
  fetchImpl = globalThis.fetch,
} = {}) {
  const parsedBaseUrl = new URL(baseUrl);
  if (parsedBaseUrl.protocol !== "https:"
    || ![LIVE_API_HOST, SANDBOX_API_HOST].includes(parsedBaseUrl.hostname)
    || parsedBaseUrl.pathname !== "/"
    || parsedBaseUrl.search
    || parsedBaseUrl.hash) {
    throw new Error("NOWPAYMENTS_API_BASE_URL must be an HTTPS NOWPayments API host.");
  }
  if (typeof fetchImpl !== "function") throw new Error("Fetch is not available in this Node.js runtime.");
  const endpoint = parsedBaseUrl.origin;

  async function request(route, { method = "GET", body, token } = {}) {
    const headers = { Accept: "application/json" };
    if (apiKey) headers["x-api-key"] = apiKey;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetchImpl(new URL(route, endpoint), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(`NOWPayments returned invalid JSON (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      const message = typeof data.message === "string" ? data.message : "request rejected";
      throw new Error(`NOWPayments HTTP ${response.status}: ${message}`);
    }
    return data;
  }

  async function createInvoice({ amountUsd, orderId, description, callbackUrl, successUrl, cancelUrl }) {
    if (!apiKey) throw new Error("NOWPAYMENTS_API_KEY is not configured.");
    const data = await request("/v1/invoice", {
      method: "POST",
      body: {
        price_amount: amountUsd,
        price_currency: "usd",
        order_id: orderId,
        order_description: description,
        ipn_callback_url: callbackUrl,
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
    });
    const invoiceUrl = new URL(data.invoice_url);
    if (String(data.id || "").length === 0
      || invoiceUrl.protocol !== "https:"
      || !CHECKOUT_HOSTS.has(invoiceUrl.hostname)) {
      throw new Error("NOWPayments returned an invalid invoice identifier or checkout URL.");
    }
    return { id: String(data.id), url: invoiceUrl.toString() };
  }

  async function authenticate() {
    if (!email || !password) throw new Error("NOWPAYMENTS_EMAIL and NOWPAYMENTS_PASSWORD are required for payouts.");
    const data = await request("/v1/auth", {
      method: "POST",
      body: { email, password },
    });
    if (typeof data.token !== "string" || data.token.length === 0) {
      throw new Error("NOWPayments did not return a payout authorization token.");
    }
    return data.token;
  }

  async function createPayout({
    token,
    address,
    amount,
    currency,
    callbackUrl,
    externalId,
  }) {
    if (!apiKey) throw new Error("NOWPAYMENTS_API_KEY is not configured.");
    const data = await request("/v1/payout", {
      method: "POST",
      token,
      body: {
        ipn_callback_url: callbackUrl,
        withdrawals: [{
          address,
          currency,
          amount,
          ipn_callback_url: callbackUrl,
          unique_external_id: externalId,
          payout_description: `Lumi withdrawal ${externalId}`,
        }],
      },
    });
    const withdrawal = Array.isArray(data.withdrawals) ? data.withdrawals[0] : null;
    if (typeof data.id !== "string" && typeof data.id !== "number") {
      throw new Error("NOWPayments did not return a payout batch identifier.");
    }
    if (!withdrawal || (typeof withdrawal.id !== "string" && typeof withdrawal.id !== "number")) {
      throw new Error("NOWPayments did not return a payout identifier.");
    }
    return {
      batchId: String(data.id),
      id: String(withdrawal.id),
      status: String(withdrawal.status || "WAITING").toLowerCase(),
    };
  }

  async function verifyPayout({ token, batchId, verificationCode }) {
    return request(`/v1/payout/${encodeURIComponent(batchId)}/verify`, {
      method: "POST",
      token,
      body: { verification_code: verificationCode },
    });
  }

  async function getPayout({ token, payoutId }) {
    const data = await request(`/v1/payout/${encodeURIComponent(payoutId)}`, { token });
    const withdrawal = Array.isArray(data) ? data[0] : data?.withdrawals?.[0] || data;
    if (!withdrawal || typeof withdrawal.status !== "string") {
      throw new Error("NOWPayments returned an invalid payout status.");
    }
    return {
      status: withdrawal.status.toLowerCase(),
      transactionHash: typeof withdrawal.hash === "string" ? withdrawal.hash : "",
      error: typeof withdrawal.error === "string" ? withdrawal.error : "",
    };
  }

  return { authenticate, createInvoice, createPayout, getPayout, verifyPayout };
}

module.exports = {
  createNowPaymentsClient,
  sortedJson,
  verifyIpnSignature,
};
