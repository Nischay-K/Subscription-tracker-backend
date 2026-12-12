import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { JWT_EXPIRES_IN, JWT_SECRET } from '../config/env.js';
import User from '../models/User.model.js';

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });

const issueToken = (user) => {
    if (!JWT_SECRET) {
        throw new Error('JWT_SECRET is not configured');
    }

    return jwt.sign(
        {
            userId: user._id.toString(),
            tokenVersion: user.tokenVersion ?? 0,
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN || '1d' },
    );
};

const validateCredentials = ({ name, email, password }, includeName = false) => {
    if (includeName && (typeof name !== 'string' || name.trim().length < 2)) {
        throw badRequest('Name must contain at least 2 characters');
    }

    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email.trim())) {
        throw badRequest('A valid email address is required');
    }

    if (typeof password !== 'string' || password.length < 6) {
        throw badRequest('Password must contain at least 6 characters');
    }
};

export const signUp = async (req, res, next) => {
    try {
        const { name, email, password } = req.body || {};
        validateCredentials({ name, email, password }, true);
        if (!JWT_SECRET) {
            throw new Error('JWT_SECRET is not configured');
        }

        const hashedPassword = await bcrypt.hash(password, 12);
        const user = await User.create({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password: hashedPassword,
        });

        res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: {
                token: issueToken(user),
                user,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const signIn = async (req, res, next) => {
    try {
        const { email, password } = req.body || {};
        if (typeof email !== 'string' || typeof password !== 'string' || !password) {
            throw badRequest('Email and password are required');
        }

        const user = await User.findOne({ email: email.trim().toLowerCase() })
            .select('+password +tokenVersion');
        const passwordMatches = user ? await bcrypt.compare(password, user.password) : false;

        if (!passwordMatches) {
            return res.status(401).json({ success: false, error: 'Invalid email or password' });
        }

        res.status(200).json({
            success: true,
            message: 'Signed in successfully',
            data: {
                token: issueToken(user),
                user,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const signOut = async (req, res, next) => {
    try {
        await User.findByIdAndUpdate(req.user._id, { $inc: { tokenVersion: 1 } });
        res.status(200).json({ success: true, message: 'Signed out successfully' });
    } catch (error) {
        next(error);
    }
};
