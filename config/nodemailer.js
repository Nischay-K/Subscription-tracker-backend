import nodemailer from "nodemailer";
import { EMAIL_PASSWORD, EMAIL_USER, RESEND_API_KEY } from "./env.js";

export const accountEmail = EMAIL_USER;

if (!RESEND_API_KEY && (!EMAIL_USER || !EMAIL_PASSWORD)) {
    console.error('EMAIL_USER and EMAIL_PASSWORD must be configured to send reminder emails');
}

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: accountEmail,
        pass: EMAIL_PASSWORD
    }
});

export default transporter;