import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import Subscription from '../models/Subscription.model.js';
import User from '../models/User.model.js';

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });
const notFound = () => Object.assign(new Error('User not found'), { statusCode: 404 });

const canAccessUser = (req, userId) => req.user.role === 'admin' || req.user.id === userId;

export const getUsers = async (req, res, next) => {
    try {
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 50);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
            throw badRequest('page must be positive and limit must be between 1 and 100');
        }

        const [users, total] = await Promise.all([
            User.find().select('name email role createdAt updatedAt')
                .sort({ createdAt: -1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit),
            User.countDocuments(),
        ]);

        res.status(200).json({
            success: true,
            data: users,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        });
    } catch (error) {
        next(error);
    }
};

export const getCurrentUser = (req, res) => {
    res.status(200).json({ success: true, data: req.user });
};

export const getUser = async (req, res, next) => {
    try {
        if (!canAccessUser(req, req.params.id)) {
            return res.status(403).json({ success: false, error: 'You cannot access this user account' });
        }

        const user = await User.findById(req.params.id);
        if (!user) {
            throw notFound();
        }

        res.status(200).json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
};

export const updateUser = async (req, res, next) => {
    try {
        if (!canAccessUser(req, req.params.id)) {
            return res.status(403).json({ success: false, error: 'You cannot update this user account' });
        }

        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            throw badRequest('A JSON object is required');
        }

        const allowedFields = ['name', 'email', 'password'];
        const unsupportedFields = Object.keys(req.body).filter((key) => !allowedFields.includes(key));
        if (unsupportedFields.length > 0) {
            throw badRequest(`Unsupported user field: ${unsupportedFields[0]}`);
        }
        if (Object.keys(req.body).length === 0) {
            throw badRequest('Provide at least one field to update');
        }

        const user = await User.findById(req.params.id).select('+tokenVersion');
        if (!user) {
            throw notFound();
        }

        if (Object.hasOwn(req.body, 'name')) {
            if (typeof req.body.name !== 'string') {
                throw badRequest('Name must be a string');
            }
            user.name = req.body.name.trim();
        }

        if (Object.hasOwn(req.body, 'email')) {
            if (typeof req.body.email !== 'string') {
                throw badRequest('Email must be a string');
            }
            user.email = req.body.email.trim().toLowerCase();
        }

        if (Object.hasOwn(req.body, 'password')) {
            if (typeof req.body.password !== 'string' || req.body.password.length < 6) {
                throw badRequest('Password must contain at least 6 characters');
            }
            user.password = await bcrypt.hash(req.body.password, 12);
            user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        }

        await user.save();
        res.status(200).json({ success: true, data: user });
    } catch (error) {
        next(error);
    }
};

const deleteAccountAndSubscriptions = async (userId, session = null) => {
    const user = await User.findById(userId).session(session);
    if (!user) {
        throw notFound();
    }

    await Subscription.deleteMany({ user: user._id }).session(session);
    await user.deleteOne(session ? { session } : {});
};

export const deleteUser = async (req, res, next) => {
    try {
        if (!canAccessUser(req, req.params.id)) {
            return res.status(403).json({ success: false, error: 'You cannot delete this user account' });
        }

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await deleteAccountAndSubscriptions(req.params.id, session);
            });
        } catch (transactionError) {
            // Standalone MongoDB servers do not support multi-document transactions.
            if (transactionError.code !== 20 && transactionError.codeName !== 'IllegalOperation') {
                throw transactionError;
            }
            await deleteAccountAndSubscriptions(req.params.id);
        } finally {
            await session.endSession();
        }

        res.status(200).json({ success: true, message: 'User account and subscriptions deleted' });
    } catch (error) {
        next(error);
    }
};
