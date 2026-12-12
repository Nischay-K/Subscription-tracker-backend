import assert from 'node:assert/strict';
import test from 'node:test';

import Subscription, { calculateNextRenewalDate } from '../models/Subscription.model.js';
import workflowClient from '../config/upstash.js';
import {
    cancelSubscription,
    getSubscriptions,
    getUserSubscriptions,
    renewSubscription,
    updateSubscription,
} from '../controllers/subscription.controllers.js';

const createMockRes = () => {
    const result = { statusCode: null, body: null };
    const res = {
        status(code) {
            result.statusCode = code;
            return {
                json(payload) {
                    result.body = payload;
                    return res;
                },
            };
        },
    };
    return { res, result };
};

test('calculateNextRenewalDate uses calendar-accurate intervals', () => {
    const janEnd = new Date('2026-01-31T00:00:00.000Z');
    const febEnd = calculateNextRenewalDate(janEnd, 'monthly');
    assert.equal(febEnd.toISOString(), '2026-02-28T00:00:00.000Z');

    const leapStart = new Date('2024-01-01T00:00:00.000Z');
    const leapEnd = calculateNextRenewalDate(leapStart, 'yearly');
    assert.equal(leapEnd.toISOString(), '2025-01-01T00:00:00.000Z');

    const weekStart = new Date('2026-05-01T12:00:00.000Z');
    assert.equal(
        calculateNextRenewalDate(weekStart, 'weekly').toISOString(),
        '2026-05-08T12:00:00.000Z',
    );
    assert.equal(
        calculateNextRenewalDate(weekStart, 'daily').toISOString(),
        '2026-05-02T12:00:00.000Z',
    );
    assert.equal(calculateNextRenewalDate(null, 'monthly'), null);
    assert.equal(calculateNextRenewalDate(weekStart, 'hourly'), null);
});

test('Subscription schema defines compound indexes for sorted user queries', () => {
    const indexes = Subscription.schema.indexes().map(([fields]) => fields);
    assert(indexes.some((idx) => idx.user === 1 && idx.renewalDate === 1 && idx._id === 1));
    assert(indexes.some((idx) => idx.user === 1 && idx.status === 1 && idx.renewalDate === 1));
});

test('Subscription pre-validate calculates renewalDate and expires past-due active subscriptions', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const activeSub = new Subscription({
        name: 'Spotify',
        price: 9.99,
        frequency: 'monthly',
        category: 'entertainment',
        paymentsMethod: 'CreditCard',
        startDate: yesterday,
        user: '507f1f77bcf86cd799439011',
    });

    await activeSub.validate();
    assert.equal(activeSub.status, 'active');
    assert(activeSub.renewalDate > yesterday);

    const oldDate = new Date('2024-01-01T00:00:00.000Z');
    const expiredSub = new Subscription({
        name: 'Old Plan',
        price: 10,
        frequency: 'monthly',
        category: 'others',
        paymentsMethod: 'PayPal',
        startDate: oldDate,
        user: '507f1f77bcf86cd799439011',
    });

    await expiredSub.validate();
    assert.equal(expiredSub.status, 'expired');
});

test('getSubscriptions filters by current user while getUserSubscriptions filters by params.id with RBAC', async () => {
    const origFind = Subscription.find;
    const origCount = Subscription.countDocuments;
    let capturedFilter = null;

    Subscription.find = (filter) => {
        capturedFilter = filter;
        return { sort: () => ({ skip: () => ({ limit: async () => [] }) }) };
    };
    Subscription.countDocuments = async () => 0;

    try {
        const own = createMockRes();
        await getSubscriptions(
            { user: { _id: 'user-123' }, query: {} },
            own.res,
            (err) => { throw err; },
        );
        assert.equal(own.result.statusCode, 200);
        assert.deepEqual(capturedFilter, { user: 'user-123' });

        const forbidden = createMockRes();
        await getUserSubscriptions(
            { user: { _id: 'user-123', id: 'user-123', role: 'user' }, params: { id: 'user-999' }, query: {} },
            forbidden.res,
            (err) => { throw err; },
        );
        assert.equal(forbidden.result.statusCode, 403);

        const adminView = createMockRes();
        await getUserSubscriptions(
            { user: { _id: 'admin-1', id: 'admin-1', role: 'admin' }, params: { id: 'user-999' }, query: {} },
            adminView.res,
            (err) => { throw err; },
        );
        assert.equal(adminView.result.statusCode, 200);
        assert.deepEqual(capturedFilter, { user: 'user-999' });
    } finally {
        Subscription.find = origFind;
        Subscription.countDocuments = origCount;
    }
});

test('updateSubscription recalculates renewalDate when frequency changes without explicit renewalDate', async () => {
    const origFindOne = Subscription.findOne;
    const origTrigger = workflowClient.trigger;
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const initialRenewal = calculateNextRenewalDate(yesterday, 'weekly');

    const fakeDoc = new Subscription({
        name: 'News',
        price: 5,
        frequency: 'weekly',
        category: 'news',
        paymentsMethod: 'Stripe',
        startDate: yesterday,
        renewalDate: initialRenewal,
        user: '507f1f77bcf86cd799439011',
    });
    fakeDoc.save = async function saveStub() {
        await this.validate();
        return this;
    };

    Subscription.findOne = async () => fakeDoc;
    workflowClient.trigger = async () => ({ workflowRunId: 'wf-1' });

    try {
        const { res, result } = createMockRes();
        await updateSubscription(
            {
                params: { id: fakeDoc.id },
                user: { _id: fakeDoc.user },
                body: { frequency: 'yearly' },
            },
            res,
            (err) => { throw err; },
        );

        assert.equal(result.statusCode, 200);
        assert.equal(
            result.body.data.renewalDate.getTime(),
            calculateNextRenewalDate(yesterday, 'yearly').getTime(),
        );
    } finally {
        Subscription.findOne = origFindOne;
        workflowClient.trigger = origTrigger;
    }
});

test('cancelSubscription marks cancelled and rejects already cancelled subscriptions', async () => {
    const origFindOne = Subscription.findOne;
    const fakeDoc = {
        status: 'active',
        async save() {
            return this;
        },
    };
    Subscription.findOne = async () => fakeDoc;

    try {
        const first = createMockRes();
        await cancelSubscription(
            { params: { id: 'sub-1' }, user: { _id: 'user-1' } },
            first.res,
            (err) => { throw err; },
        );
        assert.equal(first.result.statusCode, 200);
        assert.equal(fakeDoc.status, 'cancelled');

        const second = createMockRes();
        await cancelSubscription(
            { params: { id: 'sub-1' }, user: { _id: 'user-1' } },
            second.res,
            (err) => { throw err; },
        );
        assert.equal(second.result.statusCode, 409);
    } finally {
        Subscription.findOne = origFindOne;
    }
});

test('renewSubscription rolls expired subscriptions forward and blocks cancelled ones', async () => {
    const origFindOne = Subscription.findOne;
    const origTrigger = workflowClient.trigger;
    workflowClient.trigger = async () => ({ workflowRunId: 'wf-renew' });

    try {
        const cancelledDoc = { status: 'cancelled' };
        Subscription.findOne = async () => cancelledDoc;
        const cancelledRes = createMockRes();
        await renewSubscription(
            { params: { id: 'sub-1' }, user: { _id: 'user-1' } },
            cancelledRes.res,
            (err) => { throw err; },
        );
        assert.equal(cancelledRes.result.statusCode, 409);

        const expiredDoc = new Subscription({
            name: 'Cloud Pro',
            price: 20,
            frequency: 'monthly',
            category: 'technology',
            paymentsMethod: 'Stripe',
            startDate: new Date('2025-01-01T00:00:00.000Z'),
            renewalDate: new Date('2025-02-01T00:00:00.000Z'),
            status: 'expired',
            user: '507f1f77bcf86cd799439011',
        });
        expiredDoc.save = async function saveStub() {
            await this.validate();
            return this;
        };
        Subscription.findOne = async () => expiredDoc;

        const renewed = createMockRes();
        await renewSubscription(
            { params: { id: expiredDoc.id }, user: { _id: expiredDoc.user } },
            renewed.res,
            (err) => { throw err; },
        );
        assert.equal(renewed.result.statusCode, 200);
        assert.equal(expiredDoc.status, 'active');
        assert(expiredDoc.startDate <= new Date());
        assert(expiredDoc.renewalDate > new Date());
    } finally {
        Subscription.findOne = origFindOne;
        workflowClient.trigger = origTrigger;
    }
});
