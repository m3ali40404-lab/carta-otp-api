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

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return json(res, 200, { ok: true });
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "Method not allowed" });

  try {
    const { email } = req.body || {};
    const normalizedEmail = String(email || "").trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return json(res, 400, { ok: false, error: "Invalid email" });
    }

    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const EMAIL_FROM = process.env.EMAIL_FROM || "Carta <noreply@cartamenu.site>";
    const OTP_SECRET = process.env.OTP_SECRET;

    if (!RESEND_API_KEY || !OTP_SECRET) {
      return json(res, 500, { ok: false, error: "Server is not configured" });
    }

    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const payload = Buffer.from(JSON.stringify({ email: normalizedEmail, code, expiresAt })).toString("base64url");
    const token = `${payload}.${sign(payload, OTP_SECRET)}`;

    const html = `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>Carta verification code</h2><p>Your verification code is:</p><div style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</div><p>This code expires in 10 minutes.</p></div>`;

    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
body: JSON.stringify({ from: EMAIL_FROM, to: normalizedEmail, reply_to: process.env.REPLY_TO, subject: "Carta verification code", html })    });

    const resendData = await resendResponse.json().catch(() => ({}));
    if (!resendResponse.ok) return json(res, 502, { ok: false, error: "Email failed", details: resendData });

    return json(res, 200, { ok: true, otpToken: token, expiresAt });
  } catch (error) {
    return json(res, 500, { ok: false, error: error.message || "Server error" });
  }
}
