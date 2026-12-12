import dayjs from 'dayjs';
import { EMAIL_FROM, RESEND_API_KEY, SERVER_URL } from '../config/env.js';
import transporter, { accountEmail } from '../config/nodemailer.js';
import { emailTemplates } from './email-template.js';

const sendViaResend = async ({ apiKey, from, to, subject, html }) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend API error (${response.status}): ${details}`);
  }
};

export const sendReminderEmail = async ({ to, type, subscription }) => {
  if (!to || !type) throw new Error('Missing required parameters');
  if (!subscription?.user) throw new Error('Subscription user is missing');

  const template = emailTemplates.find((t) => t.label === type);

  if (!template) throw new Error('Invalid email type');

  const baseUrl = SERVER_URL?.trim().replace(/\/+$/, '');
  const senderEmail = accountEmail || process.env.EMAIL_USER;
  const supportEmail = senderEmail || process.env.EMAIL_FROM || EMAIL_FROM;
  const mailInfo = {
    userName: subscription.user.name,
    subscriptionName: subscription.name,
    renewalDate: dayjs(subscription.renewalDate).format('MMM D, YYYY'),
    planName: subscription.name,
    price: `${subscription.currency} ${subscription.price} (${subscription.frequency})`,
    paymentMethod: subscription.paymentsMethod,
    accountSettingsLink: baseUrl ? `${baseUrl}/api/v1/users/me` : '#',
    supportLink: supportEmail ? `mailto:${supportEmail}` : '#',
  };

  const html = template.generateBody(mailInfo);
  const subject = template.generateSubject(mailInfo);

  const resendApiKey = process.env.RESEND_API_KEY || RESEND_API_KEY;
  if (resendApiKey) {
    const from = process.env.EMAIL_FROM || EMAIL_FROM || senderEmail || 'SubDub <onboarding@resend.dev>';
    await sendViaResend({ apiKey: resendApiKey, from, to, subject, html });
    return;
  }

  if (!senderEmail) throw new Error('EMAIL_USER is not configured');

  await transporter.sendMail({
    from: senderEmail,
    to,
    subject,
    html,
  });
};