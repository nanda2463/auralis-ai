import dns from 'node:dns/promises';
import net from 'node:net';
import { google } from 'googleapis';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { OTP_TTL_MINUTES } from './otpService.js';

let smtpTransport = null;
let smtpTransportKey = '';
let resendClient = null;
let resendClientKey = '';

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildAuralisOtpHtml = ({ name, otp, purpose }) => {
  const isReset = purpose === 'password_reset';
  const heading = isReset ? 'Reset your Auralis AI password' : 'Verify your Auralis AI account';
  const intro = isReset
    ? 'We received a request to reset the password for your Auralis AI workspace.'
    : 'Use the one-time verification code below to complete your Auralis AI registration.';
  const warning = isReset
    ? 'If you did not request a password reset, please ignore this email and ensure your account password remains secure.'
    : 'If you did not create an Auralis AI account, you can safely ignore this email.';

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #0f172a; color: #f8fafc; border-radius: 16px; border: 1px solid #334155;">
      <div style="margin-bottom: 20px;">
        <span style="display: inline-block; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #a78bfa;">
          Auralis AI Security
        </span>
      </div>
      <h2 style="margin: 0 0 12px; font-size: 22px; color: #ffffff;">${heading}</h2>
      <p style="margin: 0 0 12px; font-size: 15px; color: #cbd5e1;">Hi ${escapeHtml(name || 'there')},</p>
      <p style="margin: 0 0 24px; font-size: 15px; line-height: 1.5; color: #cbd5e1;">${intro}</p>
      <div style="background: #1e293b; border: 1px solid #475569; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
        <div style="font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #38bdf8; font-family: monospace;">
          ${escapeHtml(otp)}
        </div>
      </div>
      <p style="margin: 0 0 16px; font-size: 14px; color: #e2e8f0;">
        This code expires in <strong>${OTP_TTL_MINUTES} minutes</strong> and can only be used once.
      </p>
      <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #94a3b8; border-top: 1px solid #334155; padding-top: 16px;">
        <strong>Security Notice:</strong> ${warning} Never share this code with anyone.
      </p>
    </div>
  `;
};

const getEmailProvider = () => (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();

const getSmtpConfig = () => {
  const provider = getEmailProvider();
  const isGmail = provider === 'gmail';
  const host = process.env.SMTP_HOST?.trim() || (isGmail ? 'smtp.gmail.com' : '');
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from = process.env.SMTP_FROM?.trim() || (user ? `Auralis AI <${user}>` : '');
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    secureEnv !== undefined && secureEnv !== ''
      ? secureEnv === 'true'
      : port === 465;

  return { provider, isGmail, host, port, user, pass, from, secure };
};

const getResendConfig = () => {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    'Auralis AI <onboarding@resend.dev>';
  return { apiKey, from };
};

const getGmailApiConfig = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN?.trim();
  const sender = process.env.SMTP_USER?.trim();
  const from = process.env.SMTP_FROM?.trim() || (sender ? `Auralis AI <${sender}>` : '');
  return { clientId, clientSecret, refreshToken, sender, from };
};

export const isGmailApiConfigured = () => {
  const { clientId, clientSecret, refreshToken, sender } = getGmailApiConfig();
  return Boolean(clientId && clientSecret && refreshToken && sender);
};

export const isResendConfigured = () => Boolean(getResendConfig().apiKey);

export const isSmtpConfigured = () => {
  const { host, user, pass } = getSmtpConfig();
  return Boolean(host && user && pass);
};

export const isEmailConfigured = () => {
  const provider = getEmailProvider();
  if (provider === 'gmail-api') return isGmailApiConfigured();
  if (provider === 'resend') return isResendConfigured();
  if (provider === 'gmail' || provider === 'smtp') return isSmtpConfigured();
  return isGmailApiConfigured() || isSmtpConfigured() || isResendConfigured();
};

export const isRealEmailConfigured = () => isEmailConfigured();

const getResendClient = () => {
  const { apiKey } = getResendConfig();
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not configured.');
  }
  if (!resendClient || resendClientKey !== apiKey) {
    resendClient = new Resend(apiKey);
    resendClientKey = apiKey;
  }
  return resendClient;
};

const resolveSmtpTargetHost = async (host, isGmail) => {
  if (!isGmail || net.isIP(host) !== 0) {
    return { connectHost: host, servername: undefined };
  }

  let addresses;
  try {
    addresses = await dns.resolve4(host);
  } catch (dnsErr) {
    console.error('[email] Gmail SMTP IPv4 DNS resolution failed:', {
      host,
      code: dnsErr?.code || null,
    });
    const err = new Error('Unable to resolve Gmail SMTP IPv4 address.');
    err.code = dnsErr?.code || 'SMTP_DNS_FAILED';
    throw err;
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    const err = new Error('No IPv4 addresses returned for Gmail SMTP host.');
    err.code = 'SMTP_DNS_EMPTY';
    throw err;
  }

  return { connectHost: addresses[0], servername: host };
};

const getSmtpTransport = async () => {
  const { host, port, user, pass, secure, isGmail } = getSmtpConfig();
  if (!host || !user || !pass) {
    throw new Error(
      'Email delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM (or RESEND_API_KEY).'
    );
  }

  const { connectHost, servername } = await resolveSmtpTargetHost(host, isGmail);
  const nextKey = `${connectHost}:${host}:${port}:${secure}:${user}`;

  if (!smtpTransport || smtpTransportKey !== nextKey) {
    smtpTransport = nodemailer.createTransport({
      host: connectHost,
      port,
      secure,
      requireTLS: !secure && port === 587,
      auth: { user, pass },
      tls: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        ...(servername ? { servername } : {}),
      },
      connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 10000),
      greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS || 10000),
      socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 15000),
    });
    smtpTransportKey = nextKey;
  }
  return smtpTransport;
};

const maskEmailForLog = (email) => {
  const str = String(email || '').trim().toLowerCase();
  const [local, domain] = str.split('@');
  if (!local || !domain) return '[invalid-email]';
  return `${local[0]}***@${domain}`;
};

const buildRawMimeMessage = ({ from, to, subject, html }) => {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
  const encodedHtml = Buffer.from(html, 'utf8').toString('base64');
  const mime = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    encodedHtml,
  ].join('\r\n');
  return Buffer.from(mime, 'utf8').toString('base64url');
};

const sendViaGmailApi = async ({ to, subject, html, purpose }) => {
  const { clientId, clientSecret, refreshToken, from } = getGmailApiConfig();
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
  const raw = buildRawMimeMessage({ from, to, subject, html });

  try {
    await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });
    console.log(`[email] ${purpose} email delivered via Gmail API to ${maskEmailForLog(to)}`);
    return { deliveredVia: 'gmail-api' };
  } catch (apiErr) {
    const status = Number(apiErr?.response?.status || apiErr?.status || apiErr?.code) || null;
    const rawMsg = String(apiErr?.message || 'Unknown Gmail API error');
    // Only record known identifiers. Google error descriptions can include sensitive data.
    const oauthReasons = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope'];
    const reason = [...oauthReasons, 'invalid_request', 'authError', 'insufficientPermissions',
      'rateLimitExceeded', 'dailyLimitExceeded', 'accessNotConfigured'].find((id) =>
      apiErr?.response?.data?.error === id || apiErr?.errors?.[0]?.reason === id ||
      rawMsg === id || rawMsg.startsWith(id + ':')
    ) || null;
    const isAuthError =
      oauthReasons.includes(reason) ||
      status === 401 ||
      status === 403 ||
      /invalid_grant|unauthorized|invalid_client|auth/i.test(rawMsg);

    console.error('[email] Gmail API delivery failed:', {
      provider: 'gmail-api',
      purpose,
      recipient: maskEmailForLog(to),
      status,
      reason,
      code: isAuthError ? 'GMAIL_API_AUTH_ERROR' : 'GMAIL_API_DELIVERY_FAILED',
    });

    const safeErr = new Error(
      isAuthError
        ? 'Gmail API authentication failed. Check Google OAuth2 credentials and refresh token.'
        : 'Unable to deliver email via Gmail API. Please try again shortly.'
    );
    safeErr.code = isAuthError ? 'GMAIL_API_AUTH_ERROR' : 'GMAIL_API_DELIVERY_FAILED';
    throw safeErr;
  }
};

export async function sendSecurityEmail(category) {
  const to = process.env.SECURITY_ALERT_EMAIL?.trim();
  const labels = {
    limit: '20 rate-limited responses within five minutes',
    auth: '30 rejected authentication requests within five minutes',
    server: '5 server errors within five minutes',
    test: 'Delivery test. No incident reported',
  };
  if (!isGmailApiConfigured() || !/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(to || '') ||
      !Object.hasOwn(labels, category)) throw new Error('Invalid alert configuration');
  await sendViaGmailApi({
    to, purpose: 'security',
    subject: 'Auralis security • ' + labels[category],
    html: '<h2>Auralis AI</h2><p>' + labels[category] + '</p><p>' + new Date().toISOString() +
      '</p><p>For an incident, review Render metrics and Cloudflare events. A threshold alone does not confirm an attack.</p>',
  });
}

export const sendOtpEmail = async ({ to, name, otp, purpose = 'email_verification' }) => {
  if (!isEmailConfigured()) {
    throw new Error(
      'Email delivery is not configured. Configure EMAIL_PROVIDER=gmail-api (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, SMTP_USER), SMTP_*, or RESEND_API_KEY on the backend.'
    );
  }

  const recipient = String(to).trim().toLowerCase();
  const subject =
    purpose === 'password_reset'
      ? 'Auralis AI — Password Reset Verification Code'
      : 'Auralis AI — Verify Your Email Address';
  const html = buildAuralisOtpHtml({ name, otp, purpose });

  const provider = getEmailProvider();
  if (provider === 'gmail-api' || (provider === '' && isGmailApiConfigured())) {
    return sendViaGmailApi({ to: recipient, subject, html, purpose });
  }

  const useSmtpFirst = provider !== 'resend' && isSmtpConfigured();
  const allowResendFallback = provider === '' || provider === 'resend';

  if (useSmtpFirst) {
    try {
      const transport = await getSmtpTransport();
      const { from, isGmail } = getSmtpConfig();
      await transport.sendMail({
        from,
        to: recipient,
        subject,
        html,
      });
      console.log(
        `[email] ${purpose} email delivered via ${isGmail ? 'Gmail SMTP' : 'SMTP'} to ${maskEmailForLog(recipient)}`
      );
      return { deliveredVia: isGmail ? 'gmail' : 'smtp' };
    } catch (smtpErr) {
      console.error('[email] SMTP delivery failed:', {
        provider: getEmailProvider() || 'smtp',
        purpose,
        recipient: maskEmailForLog(recipient),
        code: smtpErr?.code || null,
        responseCode: smtpErr?.responseCode || null,
        command: smtpErr?.command || null,

      });
      if (!allowResendFallback || !isResendConfigured()) {
        const safeErr = new Error('Unable to deliver email via SMTP. Check SMTP configuration and credentials.');
        safeErr.code = smtpErr?.code || 'SMTP_DELIVERY_FAILED';
        throw safeErr;
      }
    }
  }

  if (!isResendConfigured()) {
    throw new Error('Email delivery provider is not configured.');
  }

  try {
    const resend = getResendClient();
    const { from } = getResendConfig();
    const result = await resend.emails.send({
      from,
      to: recipient,
      subject,
      html,
    });
    if (result?.error) {
      const resendError = new Error(result.error.message || 'Resend email delivery failed');
      resendError.name = result.error.name || 'ResendError';
      throw resendError;
    }
    console.log(`[email] ${purpose} email delivered via Resend to ${maskEmailForLog(recipient)}`);
    return { deliveredVia: 'resend' };
  } catch (resendErr) {
    console.error('[email] Resend delivery failed:', {
      purpose,
      recipient: maskEmailForLog(recipient),
      name: resendErr?.name || null,
    });
    throw new Error('Email delivery failed.');
  }
};
