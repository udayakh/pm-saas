/**
 * Email transport stub.
 *
 * In development we log emails to the console so the forgot-password and
 * invitation flows are testable without a real provider. To ship to
 * production, replace `send()` with a Resend/SES/Postmark call.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function send(msg: EmailMessage): Promise<void> {
  if (process.env.NODE_ENV === "production" && process.env.EMAIL_PROVIDER) {
    // TODO: wire up Resend, SES, Postmark, etc.
    // Example with Resend:
    //   await resend.emails.send({ from: process.env.EMAIL_FROM!, ...msg });
    throw new Error("EMAIL_PROVIDER set but no transport implemented in src/lib/email.ts");
  }
  // Dev: log to server console
  console.log("\n────── ✉  EMAIL (dev) ──────");
  console.log("To:", msg.to);
  console.log("Subject:", msg.subject);
  console.log(msg.text);
  console.log("─────────────────────────────\n");
}
