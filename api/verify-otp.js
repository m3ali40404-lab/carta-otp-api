import crypto from "crypto";

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end(JSON.stringify(data));
}

function sign(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

function safeEqual(a, b) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return json(res, 200, { ok: true });
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "Method not allowed" });

  try {
    const { email, code, otpToken } = req.body || {};
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const normalizedCode = String(code || "").trim();
    const OTP_SECRET = process.env.OTP_SECRET;

    if (!OTP_SECRET) return json(res, 500, { ok: false, error: "Server is not configured" });
    if (!otpToken || !otpToken.includes(".")) return json(res, 400, { ok: false, verified: false, error: "Invalid token" });

    const [payload, signature] = otpToken.split(".");
    const expectedSignature = sign(payload, OTP_SECRET);

    if (!safeEqual(signature, expectedSignature)) {
      return json(res, 401, { ok: false, verified: false, error: "Invalid signature" });
    }

    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (Date.now() > Number(data.expiresAt)) return json(res, 410, { ok: false, verified: false, error: "Code expired" });

    const verified = normalizedEmail === String(data.email).toLowerCase() && normalizedCode === String(data.code);
    return json(res, 200, { ok: true, verified });
  } catch (error) {
    return json(res, 500, { ok: false, verified: false, error: error.message || "Server error" });
  }
}
