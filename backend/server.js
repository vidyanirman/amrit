"use strict";

const http = require("node:http");

const PORT = Number(process.env.PORT || 3000);
const GROQ_API_KEY = process.env.GROQ_API_KEY;
// llama-3.3-70b-versatile was retired on 2026-08-16; use its supported successor.
const GROQ_MODEL = "openai/gpt-oss-120b";
// Always allow the production GitHub Pages origin. Add configured custom origins too.
const ALLOWED_ORIGINS = new Set([
  "https://vidyanirman.github.io",
  "https://editnex.site",
  "https://www.editnex.site",
  ...(process.env.FRONTEND_ORIGIN || "").split(",").map((origin) => origin.trim())
].filter(Boolean));

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const requestCounts = new Map();

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;

  if (!ALLOWED_ORIGINS.has(origin)) return false;

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
  return true;
}

function isRateLimited(ip) {
  const now = Date.now();
  const current = requestCounts.get(ip);

  if (!current || now - current.startedAt >= WINDOW_MS) {
    requestCounts.set(ip, { startedAt: now, count: 1 });
    return false;
  }

  current.count += 1;
  return current.count > MAX_REQUESTS_PER_WINDOW;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 20_000) {
        reject(new Error("Request too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

async function handleChat(req, res) {
  if (!GROQ_API_KEY) {
    return sendJson(res, 503, { error: "AI service is not configured yet." });
  }

  const ip = req.socket.remoteAddress || "unknown";
  if (isRateLimited(ip)) {
    return sendJson(res, 429, { error: "Too many requests. Please wait a minute." });
  }

  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    return sendJson(res, error.message === "Request too large" ? 413 : 400, {
      error: error.message
    });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 4000) {
    return sendJson(res, 400, { error: "Message must be between 1 and 4000 characters." });
  }

  const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
  const safeHistory = history
    .filter((item) =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string"
    )
    .map((item) => ({
      role: item.role,
      content: item.content.slice(0, 4000)
    }));

  const messages = [
    {
      role: "system",
      content: "You are EDITNEX AI, a helpful text-only assistant. Be clear, safe, and concise.\n\nRESPONSE STYLE RULES (always follow): Return every answer in one consistent, clean format. Do not decorate replies with emojis, Unicode art, arrows, checkmarks, repeated punctuation, or random symbols. Use plain Markdown only: a short opening answer in 1-2 sentences; concise section headings using ## only when the answer has multiple parts; simple hyphen bullets for lists; **bold** only for important words or labels; numbered lists only for ordered steps. Keep paragraphs short and spacing consistent. Do not add a heading for a one-paragraph answer. Avoid tables unless comparison genuinely requires one. Never output decorative separators or symbol-only lines. Match the user language, including Hinglish or Hindi. Preserve code in fenced code blocks when code is requested."
    },
    ...safeHistory,
    { role: "user", content: message }
  ];

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages,
        temperature: 0.7,
        max_completion_tokens: 800
      }),
      signal: AbortSignal.timeout(30_000)
    });

    if (!response.ok) {
      let providerMessage = "No provider error details";
      try {
        const providerError = await response.json();
        providerMessage = providerError?.error?.message || providerError?.message || providerMessage;
      } catch {}
      console.error("Groq request failed:", response.status, providerMessage.slice(0, 500));
      // Return safe diagnostic status only; never expose credentials or request headers.
      const publicReason = response.status === 401 || response.status === 403
        ? "The AI provider rejected the API key or account permissions."
        : response.status === 429
          ? "The AI provider rate limit or usage quota was reached."
          : response.status === 400
            ? "The AI provider rejected the request. Check model compatibility."
            : "The AI provider is temporarily unavailable.";
      return sendJson(res, 502, {
        error: publicReason,
        providerStatus: response.status
      });
    }

    const data = await response.json();
    const reply = data && data.choices && data.choices[0] &&
      data.choices[0].message && data.choices[0].message.content;

    if (typeof reply !== "string" || !reply.trim()) {
      return sendJson(res, 502, { error: "The AI returned an empty response. Please try again." });
    }

    return sendJson(res, 200, { reply: reply.trim() });
  } catch (error) {
    console.error("Groq connection error:", error?.name || "Error", error?.message || "Unknown error");
    return sendJson(res, 502, { error: "Could not reach the AI service. Please try again." });
  }
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "") || "/";

  if (!applyCors(req, res)) {
    return sendJson(res, 403, { error: "Origin not allowed." });
  }

  if (req.method === "OPTIONS" && pathname === "/api/chat") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === "GET" && (pathname === "/" || pathname === "/health")) {
    return sendJson(res, 200, { ok: true, service: "editnex-ai-backend" });
  }

  if (req.method === "POST" && pathname === "/api/chat") {
    return handleChat(req, res);
  }

  return sendJson(res, 404, { error: "Not found.", path: pathname });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`EDITNEX AI backend listening on port ${PORT}`);
});
