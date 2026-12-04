import "server-only";

export interface SendPasswordResetEmailInput {
  to: string;
  recipientName: string;
  resetToken: string;
  expiresAt: string;
}

export interface EmailDeliveryResult {
  sent: boolean;
  provider: "resend" | "webhook" | "none";
  error?: string;
}

export function isEmailDeliveryConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() || env.MAIL_WEBHOOK_URL?.trim());
}

function buildResetEmailContent(input: SendPasswordResetEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const expiresLabel = new Date(input.expiresAt).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const subject = "Kode Reset Kata Sandi — KurirTracker";
  const text = [
    `Halo ${input.recipientName},`,
    "",
    "Anda menerima email ini karena ada permintaan reset kata sandi untuk akun KurirTracker Anda.",
    `Kode Reset: ${input.resetToken}`,
    `Berlaku hingga: ${expiresLabel} WIB`,
    "",
    "Jika Anda tidak merasa meminta reset kata sandi, abaikan email ini.",
  ].join("\n");

  const safeName = input.recipientName
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const safeToken = input.resetToken
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const html = `
    <div style="font-family:'Google Sans',Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">
      <h2 style="margin:0 0 12px;color:#0f766e">Reset Kata Sandi KurirTracker</h2>
      <p style="margin:0 0 12px;line-height:1.5">Halo <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 16px;line-height:1.5">Gunakan kode berikut untuk mengatur ulang kata sandi akun Anda:</p>
      <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:10px;padding:14px 16px;font-family:monospace;font-size:16px;font-weight:700;letter-spacing:0.5px;text-align:center;color:#0f172a">
        ${safeToken}
      </div>
      <p style="margin:14px 0 0;font-size:13px;color:#475569">Berlaku hingga <strong>${expiresLabel} WIB</strong> (sekali pakai).</p>
      <p style="margin:12px 0 0;font-size:12px;color:#64748b">Abaikan email ini bila Anda tidak mengajukan permintaan reset sandi.</p>
    </div>
  `.trim();

  return { subject, text, html };
}

/**
 * Mengirim email kode reset kata sandi melalui Resend API (`RESEND_API_KEY`)
 * atau webhook email kustom (`MAIL_WEBHOOK_URL`).
 */
export async function sendPasswordResetEmail(
  input: SendPasswordResetEmailInput,
): Promise<EmailDeliveryResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  const fromAddress =
    process.env.MAIL_FROM?.trim() ||
    "KurirTracker <no-reply@kurirtracker.local>";

  const { subject, text, html } = buildResetEmailContent(input);

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [input.to],
          subject,
          text,
          html,
        }),
      });
      if (!res.ok) {
        const bodyText = await res.text().catch(() => "");
        return {
          sent: false,
          provider: "resend",
          error: `Resend HTTP ${res.status}: ${bodyText.slice(0, 160)}`,
        };
      }
      return { sent: true, provider: "resend" };
    } catch (err) {
      return {
        sent: false,
        provider: "resend",
        error:
          err instanceof Error ? err.message : "Gagal menghubungi Resend API.",
      };
    }
  }

  if (webhookUrl) {
    try {
      const webhookSecret = process.env.MAIL_WEBHOOK_SECRET?.trim();
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(webhookSecret
            ? { Authorization: `Bearer ${webhookSecret}` }
            : {}),
        },
        body: JSON.stringify({
          to: input.to,
          from: fromAddress,
          subject,
          text,
          html,
          resetToken: input.resetToken,
          expiresAt: input.expiresAt,
        }),
      });
      if (!res.ok) {
        return {
          sent: false,
          provider: "webhook",
          error: `Mail webhook HTTP ${res.status}`,
        };
      }
      return { sent: true, provider: "webhook" };
    } catch (err) {
      return {
        sent: false,
        provider: "webhook",
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghubungi mail webhook.",
      };
    }
  }

  return { sent: false, provider: "none" };
}
