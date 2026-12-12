import Subscription, { calculateNextRenewalDate } from '../models/Subscription.model.js';
import workflowClient  from '../config/upstash.js'
import { SERVER_URL } from '../config/env.js';

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });

const editableFields = [
    'name',
    'price',
    'currency',
    'frequency',
    'category',
    'paymentsMethod',
    'startDate',
    'renewalDate',
];

const getEditableValues = (body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw badRequest('A JSON object is required');
    }

    const unsupportedField = Object.keys(body).find((key) => !editableFields.includes(key));
    if (unsupportedField) {
        throw badRequest(`Unsupported subscription field: ${unsupportedField}`);
    }

    const values = Object.fromEntries(
        Object.entries(body).filter(([key]) => editableFields.includes(key)),
    );

    if (Object.keys(values).length === 0) {
        throw badRequest('Provide at least one editable subscription field');
    }

    return values;
};

const getPagination = (query) => {
    const page = Number(query.page || 1);
    const limit = Number(query.limit || 50);

    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw badRequest('page must be positive and limit must be between 1 and 100');
    }

    return { page, limit };
};

const scheduleReminderWorkflow = async (subscription, actionLabel = 'created') => {
    const baseUrl = SERVER_URL?.trim().replace(/\/+$/, '');
    if (!baseUrl) {
        console.error('SERVER_URL is not configured; subscription reminder workflow was not scheduled');
        return `Subscription ${actionLabel}, but reminder scheduling is unavailable`;
    }

    try {
        await workflowClient.trigger({
            url: `${baseUrl}/api/v1/workflows/subscription/reminder`,
            body: { subscriptionId: subscription.id },
            headers: { 'content-type': 'application/json' },
            retries: 0,
        });
        return null;
    } catch (workflowError) {
        console.error('Failed to schedule subscription reminder:', workflowError);
        return `Subscription ${actionLabel}, but reminder scheduling failed`;
    }
};

export const createSubscription = async (req, res, next) => {
    try {
        const values = getEditableValues(req.body);
        const subscription = await Subscription.create({
            ...values,
            user: req.user._id,
        });

        const warning = subscription.status === 'active'
            ? await scheduleReminderWorkflow(subscription, 'created')
            : null;
        const payload = warning
            ? { success: true, data: subscription, warning }
            : { success: true, data: subscription };

        res.status(201).json(payload);
    } catch (error) {
        next(error);
    }
};

export const getSubscriptions = async (req, res, next) => {
    try {
        const { page, limit } = getPagination(req.query);
        const filter = { user: req.user._id };
        const [subscriptions, total] = await Promise.all([
            Subscription.find(filter)
                .sort({ renewalDate: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit),
            Subscription.countDocuments(filter),
        ]);

        res.status(200).json({
            success: true,
            data: subscriptions,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        });
    } catch (error) {
        next(error);
    }
};

export const getUpcomingRenewals = async (req, res, next) => {
    try {
        const { page, limit } = getPagination(req.query);
        const now = new Date();
        const sevenDaysFromNow = new Date(now);
        sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);
        const filter = {
            user: req.user._id,
            status: 'active',
            renewalDate: { $gte: now, $lte: sevenDaysFromNow },
        };
        const [subscriptions, total] = await Promise.all([
            Subscription.find(filter)
                .sort({ renewalDate: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit),
            Subscription.countDocuments(filter),
        ]);

        res.status(200).json({
            success: true,
            data: subscriptions,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        });
    } catch (error) {
        next(error);
    }
};

export const getUserSubscriptions = async (req, res, next) => {
    try {
        if (req.user.role !== 'admin' && req.user.id !== req.params.id) {
            return res.status(403).json({ success: false, error: "You cannot access another user's subscriptions" });
        }

        const { page, limit } = getPagination(req.query);
        const filter = { user: req.params.id };
        const [subscriptions, total] = await Promise.all([
            Subscription.find(filter)
                .sort({ renewalDate: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit),
            Subscription.countDocuments(filter),
        ]);

        res.status(200).json({
            success: true,
            data: subscriptions,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        });
    } catch (error) {
        next(error);
    }
};

export const getSubscription = async (req, res, next) => {
    try {
        const subscription = await Subscription.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!subscription) {
            return res.status(404).json({ success: false, error: 'Subscription not found' });
        }

        res.status(200).json({ success: true, data: subscription });
    } catch (error) {
        next(error);
    }
};

export const updateSubscription = async (req, res, next) => {
    try {
        const values = getEditableValues(req.body);
        const subscription = await Subscription.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!subscription) {
            return res.status(404).json({ success: false, error: 'Subscription not found' });
        }

        const previousRenewalTime = subscription.renewalDate?.getTime();
        Object.assign(subscription, values);
        if (
            !Object.hasOwn(values, 'renewalDate') &&
            (Object.hasOwn(values, 'startDate') || Object.hasOwn(values, 'frequency'))
        ) {
            subscription.renewalDate = undefined;
        }
        await subscription.save();

        let warning = null;
        if (subscription.status === 'active' && subscription.renewalDate?.getTime() !== previousRenewalTime) {
            warning = await scheduleReminderWorkflow(subscription, 'updated');
        }

        const payload = warning
            ? { success: true, data: subscription, warning }
            : { success: true, data: subscription };
        res.status(200).json(payload);
    } catch (error) {
        next(error);
    }
};

export const deleteSubscription = async (req, res, next) => {
    try {
        const subscription = await Subscription.findOneAndDelete({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!subscription) {
            return res.status(404).json({ success: false, error: 'Subscription not found' });
        }

        res.status(200).json({ success: true, message: 'Subscription deleted' });
    } catch (error) {
        next(error);
    }
};

export const cancelSubscription = async (req, res, next) => {
    try {
        const subscription = await Subscription.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!subscription) {
            return res.status(404).json({ success: false, error: 'Subscription not found' });
        }

        if (subscription.status === 'cancelled') {
            return res.status(409).json({ success: false, error: 'Subscription is already cancelled' });
        }

        subscription.status = 'cancelled';
        await subscription.save();
        res.status(200).json({ success: true, data: subscription });
    } catch (error) {
        next(error);
    }
};

export const renewSubscription = async (req, res, next) => {
    try {
        const subscription = await Subscription.findOne({
            _id: req.params.id,
            user: req.user._id,
        });

        if (!subscription) {
            return res.status(404).json({ success: false, error: 'Subscription not found' });
        }

        if (subscription.status === 'cancelled') {
            return res.status(409).json({ success: false, error: 'Cannot renew a cancelled subscription' });
        }

        const now = new Date();
        if (subscription.renewalDate <= now) {
            let nextStart = new Date(subscription.renewalDate);
            let nextRenewal = calculateNextRenewalDate(nextStart, subscription.frequency);

            while (nextRenewal && nextRenewal <= now) {
                nextStart = nextRenewal;
                nextRenewal = calculateNextRenewalDate(nextStart, subscription.frequency);
            }

            subscription.startDate = nextStart;
            subscription.renewalDate = nextRenewal;
        } else {
            subscription.renewalDate = calculateNextRenewalDate(
                subscription.renewalDate,
                subscription.frequency,
            );
        }

        subscription.status = 'active';
        await subscription.save();

        const warning = await scheduleReminderWorkflow(subscription, 'renewed');
        const payload = warning
            ? { success: true, data: subscription, warning }
            : { success: true, data: subscription };

        res.status(200).json(payload);
    } catch (error) {
        next(error);
    }
};
