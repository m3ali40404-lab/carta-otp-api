import admin from "firebase-admin";
import { Resend } from "resend";

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end(JSON.stringify(data));
}

function initFirebase() {
  if (admin.apps.length) return;

  const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return json(res, 200, { ok: true });
  if (req.method !== "POST") {
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  try {
    const { email } = req.body || {};
    const normalizedEmail = String(email || "").trim().toLowerCase();

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return json(res, 400, { ok: false, error: "Invalid email" });
    }

    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      return json(res, 500, { ok: false, error: "Server is not configured" });
    }

    initFirebase();

    await admin.auth().getUserByEmail(normalizedEmail);

    const resetLink = await admin.auth().generatePasswordResetLink(normalizedEmail);

    const resend = new Resend(process.env.RESEND_API_KEY);

    await resend.emails.send({
      from: process.env.EMAIL_FROM,
      to: normalizedEmail,
      subject: "إعادة تعيين كلمة المرور - Carta",
      html: `
        <div style="font-family:Arial,sans-serif;direction:rtl;text-align:right;line-height:1.8">
          <h2>إعادة تعيين كلمة المرور</h2>
          <p>مرحباً،</p>
          <p>اضغط على الزر التالي لتعيين كلمة مرور جديدة لحسابك في Carta.</p>
          <p>
            <a href="${resetLink}" style="background:#d4af37;color:#111;padding:12px 20px;text-decoration:none;border-radius:8px;display:inline-block">
              تعيين كلمة مرور جديدة
            </a>
          </p>
          <p>إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة.</p>
          <p>Carta</p>
        </div>
      `,
    });

    return json(res, 200, { ok: true });
  } catch (error) {
    console.error(error);
    return json(res, 400, { ok: false, error: "Unable to send reset email" });
  }
}