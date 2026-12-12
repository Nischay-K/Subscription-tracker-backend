import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';

import { JWT_SECRET } from '../config/env.js';
import User from '../models/User.model.js';
import authorize from '../middlewares/auth.middlewares.js';
import requireAdmin from '../middlewares/admin.middlewares.js';
import arcjetMiddleware from '../middlewares/arcjet.middlewares.js';
import errorMiddleware from '../middlewares/error.middlewares.js';

const createMockRes = () => {
    const result = { statusCode: null, body: null, headersSent: false };
    const res = {
        get headersSent() {
            return result.headersSent;
        },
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

test('authorize rejects missing tokens and revoked tokenVersion, and attaches user when valid', async () => {
    if (!JWT_SECRET) {
        return;
    }

    const missing = createMockRes();
    await authorize({ headers: {} }, missing.res, () => {});
    assert.equal(missing.result.statusCode, 401);

    const origFindById = User.findById;
    try {
        const validUser = { _id: 'u1', id: 'u1', role: 'user', tokenVersion: 2 };
        User.findById = () => ({ select: async () => validUser });

        const staleToken = jwt.sign({ userId: 'u1', tokenVersion: 1 }, JWT_SECRET, { expiresIn: '1h' });
        const stale = createMockRes();
        await authorize({ headers: { authorization: `Bearer ${staleToken}` } }, stale.res, () => {});
        assert.equal(stale.result.statusCode, 401);

        const freshToken = jwt.sign({ userId: 'u1', tokenVersion: 2 }, JWT_SECRET, { expiresIn: '1h' });
        const req = { headers: { authorization: `Bearer ${freshToken}` } };
        const ok = createMockRes();
        let nextCalled = false;
        await authorize(req, ok.res, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, true);
        assert.equal(req.user, validUser);
    } finally {
        User.findById = origFindById;
    }
});

test('requireAdmin enforces admin role', () => {
    const denied = createMockRes();
    requireAdmin({ user: { role: 'user' } }, denied.res, () => {});
    assert.equal(denied.result.statusCode, 403);

    let nextCalled = false;
    requireAdmin({ user: { role: 'admin' } }, createMockRes().res, () => {
        nextCalled = true;
    });
    assert.equal(nextCalled, true);
});

test('arcjetMiddleware bypasses health/docs GET/HEAD and workflow endpoints', async () => {
    let passes = 0;
    for (const req of [
        { method: 'GET', path: '/' },
        { method: 'HEAD', path: '/' },
        { method: 'GET', path: '/api-docs' },
        { method: 'GET', path: '/api-docs.json' },
        { method: 'POST', path: '/api/v1/workflows/subscription/reminder' },
    ]) {
        await arcjetMiddleware(req, {}, () => {
            passes += 1;
        });
    }
    assert.equal(passes, 5);
});

test('errorMiddleware maps Mongoose/JSON errors cleanly and hides 500 details', () => {
    const cast = createMockRes();
    errorMiddleware({ name: 'CastError' }, {}, cast.res, () => {});
    assert.equal(cast.result.statusCode, 404);

    const dup = createMockRes();
    errorMiddleware({ code: 11000 }, {}, dup.res, () => {});
    assert.equal(dup.result.statusCode, 409);

    const val = createMockRes();
    errorMiddleware(
        { name: 'ValidationError', errors: { a: { message: 'Name required' } } },
        {},
        val.res,
        () => {},
    );
    assert.equal(val.result.statusCode, 400);
    assert.equal(val.result.body.error, 'Name required');

    const parse = createMockRes();
    errorMiddleware({ type: 'entity.parse.failed' }, {}, parse.res, () => {});
    assert.equal(parse.result.statusCode, 400);

    const origConsoleError = console.error;
    console.error = () => {};
    try {
        const internal = createMockRes();
        errorMiddleware(new Error('sensitive db error'), {}, internal.res, () => {});
        assert.equal(internal.result.statusCode, 500);
        assert.equal(internal.result.body.error, 'Internal server error');
    } finally {
        console.error = origConsoleError;
    }
});
