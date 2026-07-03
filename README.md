# carta-otp-api

Backend بسيط لتطبيق Carta لإرسال OTP عبر Resend ونشره على Vercel.

Environment Variables في Vercel:
- RESEND_API_KEY
- EMAIL_FROM مثال: Carta <noreply@cartamenu.site>
- OTP_SECRET نص طويل عشوائي

Endpoints:
POST /api/send-otp
POST /api/verify-otp
