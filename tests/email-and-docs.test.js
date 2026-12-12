import assert from 'node:assert/strict';
import test from 'node:test';

process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';

const { default: app } = await import('../app.js');
const { generateEmailTemplate } = await import('../utils/email-template.js');
const { sendReminderEmail } = await import('../utils/send-email.js');
const { default: transporter } = await import('../config/nodemailer.js');
const { buildOpenApiSpec } = await import('../utils/openapi.js');
const { default: Subscription } = await import('../models/Subscription.model.js');

test('Subscription schema defines compound indexes for renewal queries', () => {
    const indexes = Subscription.schema.indexes().map(([fields]) => fields);
    assert(indexes.some((idx) => idx.user === 1 && idx.renewalDate === 1 && idx._id === 1));
    assert(indexes.some((idx) => idx.user === 1 && idx.status === 1 && idx.renewalDate === 1));
});

test('generateEmailTemplate escapes HTML and avoids undefined links', () => {
    const html = generateEmailTemplate({
        userName: '<script>alert(1)</script>',
        subscriptionName: 'Pro & Plus',
        renewalDate: 'Dec 20, 2026',
        planName: 'Pro',
        price: 'USD 10 (monthly)',
        paymentMethod: 'Stripe',
        daysLeft: 5,
    });

    assert(!html.includes('undefined'));
    assert(!html.includes('<script>'));
    assert(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert(html.includes('Pro &amp; Plus'));
});

test('sendReminderEmail sends formatted HTML with valid links via SMTP fallback', async () => {
    const origSendMail = transporter.sendMail;
    const origResendKey = process.env.RESEND_API_KEY;
    const origEmailUser = process.env.EMAIL_USER;
    let sentMail = null;
    delete process.env.RESEND_API_KEY;
    process.env.EMAIL_USER = origEmailUser || 'sender@example.com';
    transporter.sendMail = async (opts) => {
        sentMail = opts;
        return { messageId: 'msg-1' };
    };

    try {
        await assert.rejects(
            () => sendReminderEmail({ to: '', type: '7 days before reminder', subscription: {} }),
            /Missing required parameters/,
        );

        await sendReminderEmail({
            to: 'alex@example.com',
            type: '7 days before reminder',
            subscription: {
                name: 'Netflix',
                price: 15,
                currency: 'USD',
                frequency: 'monthly',
                paymentsMethod: 'CreditCard',
                renewalDate: new Date('2026-12-20T00:00:00.000Z'),
                user: { name: 'Alex' },
            },
        });

        assert.equal(sentMail.to, 'alex@example.com');
        assert(sentMail.subject.includes('Netflix'));
        assert(!sentMail.html.includes('undefined'));
    } finally {
        transporter.sendMail = origSendMail;
        if (origResendKey !== undefined) {
            process.env.RESEND_API_KEY = origResendKey;
        }
        if (origEmailUser === undefined) delete process.env.EMAIL_USER;
        else process.env.EMAIL_USER = origEmailUser;
    }
});

test('sendReminderEmail uses Resend REST API when RESEND_API_KEY is configured', async () => {
    const origFetch = globalThis.fetch;
    const origKey = process.env.RESEND_API_KEY;
    const origFrom = process.env.EMAIL_FROM;
    let fetchCall = null;

    process.env.RESEND_API_KEY = 're_test_123';
    process.env.EMAIL_FROM = 'SubDub <alerts@subdub.dev>';
    globalThis.fetch = async (url, init) => {
        fetchCall = { url, init };
        return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
    };

    try {
        await sendReminderEmail({
            to: 'alex@example.com',
            type: '1 days before reminder',
            subscription: {
                name: 'Figma',
                price: 12,
                currency: 'USD',
                frequency: 'monthly',
                paymentsMethod: 'Stripe',
                renewalDate: new Date('2026-12-20T00:00:00.000Z'),
                user: { name: 'Alex' },
            },
        });

        assert.equal(fetchCall.url, 'https://api.resend.com/emails');
        assert.equal(fetchCall.init.headers.Authorization, 'Bearer re_test_123');
        const body = JSON.parse(fetchCall.init.body);
        assert.deepEqual(body.to, ['alex@example.com']);
        assert.equal(body.from, 'SubDub <alerts@subdub.dev>');
    } finally {
        globalThis.fetch = origFetch;
        if (origKey === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = origKey;
        if (origFrom === undefined) delete process.env.EMAIL_FROM;
        else process.env.EMAIL_FROM = origFrom;
    }
});

test('buildOpenApiSpec documents all subscription lifecycle routes including renew', () => {
    const spec = buildOpenApiSpec('https://example.com');
    assert.equal(spec.openapi, '3.0.3');
    assert.equal(spec.servers[0].url, 'https://example.com');
    assert(spec.paths['/api/v1/subscriptions/{id}/renew']?.put);
    assert(spec.paths['/api/v1/subscriptions/{id}/cancel']?.put);
    assert(spec.components.securitySchemes.bearerAuth);
});

test('HTTP routes serve welcome page, Swagger UI, OpenAPI JSON, and 404 fallback', async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
        const home = await fetch(`${baseUrl}/`);
        assert.equal(home.status, 200);
        assert.equal(await home.text(), 'Welcome to the Subscription API!!');

        const docs = await fetch(`${baseUrl}/api-docs`);
        assert.equal(docs.status, 200);
        const docsHtml = await docs.text();
        assert(docsHtml.includes('SwaggerUIBundle'));

        const specRes = await fetch(`${baseUrl}/api-docs.json`);
        assert.equal(specRes.status, 200);
        const specJson = await specRes.json();
        assert.equal(specJson.openapi, '3.0.3');

        const notFound = await fetch(`${baseUrl}/does-not-exist`);
        assert.equal(notFound.status, 404);
        const notFoundJson = await notFound.json();
        assert.equal(notFoundJson.success, false);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
