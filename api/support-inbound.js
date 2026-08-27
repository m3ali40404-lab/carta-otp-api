function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const event = req.body;

    // نتعامل فقط مع الرسائل الواردة
    if (!event || event.type !== "email.received") {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const emailId = event.data?.email_id;
    const recipients = Array.isArray(event.data?.to) ? event.data.to : [];

    // نحول فقط الرسائل المرسلة إلى بريد الدعم
    const isSupportEmail = recipients.some(
      (email) =>
        String(email).toLowerCase().includes("support@cartamenu.site")
    );

    if (!emailId || !isSupportEmail) {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        ok: false,
        error: "RESEND_API_KEY is not configured",
      });
    }

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "Carta-Support-Forwarder/1.0",
    };

    // جلب محتوى الرسالة الأصلية من Resend
    const receivedResponse = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
      { headers }
    );

    const received = await receivedResponse.json();

    if (!receivedResponse.ok) {
      return res.status(502).json({
        ok: false,
        error: "Failed to retrieve received email",
        details: received,
      });
    }

    const originalFrom = received.from || event.data?.from || "Unknown sender";
    const replyTo =
      Array.isArray(received.reply_to) && received.reply_to.length > 0
        ? received.reply_to[0]
        : originalFrom;

    const originalSubject =
      received.subject || event.data?.subject || "رسالة دعم";

    let originalContent = "";

    if (received.html) {
      originalContent = received.html;
    } else {
      originalContent = `<pre style="white-space:pre-wrap;font-family:Arial,sans-serif">${escapeHtml(
        received.text || ""
      )}</pre>`;
    }

    const forwardedHtml = `
      <div style="font-family:Arial,sans-serif;line-height:1.7">
        <p><strong>رسالة جديدة إلى دعم Carta</strong></p>
        <p><strong>من:</strong> ${escapeHtml(originalFrom)}</p>
        <p><strong>إلى:</strong> support@cartamenu.site</p>
        <p><strong>الموضوع:</strong> ${escapeHtml(originalSubject)}</p>
        <hr>
        ${originalContent}
      </div>
    `;

    // جلب المرفقات إن وجدت
    const attachments = [];

    for (const attachment of received.attachments || []) {
      try {
        const attachmentResponse = await fetch(
          `https://api.resend.com/emails/receiving/${encodeURIComponent(
            emailId
          )}/attachments/${encodeURIComponent(attachment.id)}`,
          { headers }
        );

        const attachmentData = await attachmentResponse.json();

        if (attachmentResponse.ok && attachmentData.download_url) {
          attachments.push({
            path: attachmentData.download_url,
            filename: attachmentData.filename || attachment.filename,
          });
        }
      } catch (_) {
        // إذا تعذر مرفق واحد لا نوقف تحويل الرسالة كاملة
      }
    }

    const sendBody = {
      from: "Carta Support <support@cartamenu.site>",
      to: ["m3ali.404@gmail.com"],
      reply_to: replyTo,
      subject: `[Carta Support] ${originalSubject}`,
      html: forwardedHtml,
    };

    if (attachments.length > 0) {
      sendBody.attachments = attachments;
    }

    // تحويل الرسالة إلى Gmail
    const forwardResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        ...headers,
        "Idempotency-Key": `support-forward-${emailId}`,
      },
      body: JSON.stringify(sendBody),
    });

    const forwardData = await forwardResponse.json();

    if (!forwardResponse.ok) {
      return res.status(502).json({
        ok: false,
        error: "Failed to forward support email",
        details: forwardData,
      });
    }

    return res.status(200).json({
      ok: true,
      forwarded: true,
      emailId,
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error?.message || "Server error",
    });
  }
}
