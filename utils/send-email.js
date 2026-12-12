import dayjs from 'dayjs';
import { SERVER_URL } from '../config/env.js';
import transporter, { accountEmail } from '../config/nodemailer.js';
import { emailTemplates } from './email-template.js';

export const sendReminderEmail = async ({ to, type, subscription }) => {
  if (!to || !type) throw new Error('Missing required parameters');
  if (!subscription?.user) throw new Error('Subscription user is missing');
  if (!accountEmail) throw new Error('EMAIL_USER is not configured');

  const template = emailTemplates.find((t) => t.label === type);

  if (!template) throw new Error('Invalid email type');

  const baseUrl = SERVER_URL?.trim().replace(/\/+$/, '');
  const mailInfo = {
    userName: subscription.user.name,
    subscriptionName: subscription.name,
    renewalDate: dayjs(subscription.renewalDate).format('MMM D, YYYY'),
    planName: subscription.name,
    price: `${subscription.currency} ${subscription.price} (${subscription.frequency})`,
    paymentMethod: subscription.paymentsMethod,
    accountSettingsLink: baseUrl ? `${baseUrl}/api/v1/users/me` : '#',
    supportLink: `mailto:${accountEmail}`,
  };

  const message = template.generateBody(mailInfo);
  const subject = template.generateSubject(mailInfo);

  const mailOptions = {
    from: accountEmail,
    to,
    subject,
    html: message,
  };

  await transporter.sendMail(mailOptions);
};