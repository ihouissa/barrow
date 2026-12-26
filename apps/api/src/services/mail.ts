import nodemailer from 'nodemailer';
import type { Config } from '../config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}
export interface Mailer {
  send(m: MailMessage): Promise<void>;
}

export function createMailer(c: Config): Mailer {
  const t = nodemailer.createTransport({ host: c.SMTP_HOST, port: c.SMTP_PORT, secure: false, ignoreTLS: true });
  return { send: async (m) => void (await t.sendMail({ from: c.MAIL_FROM, ...m })) };
}
