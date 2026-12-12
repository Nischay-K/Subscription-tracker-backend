import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/env.js';
import User from '../models/User.model.js';

const unauthorized = (res) => res.status(401).json({
    success: false,
    error: 'Unauthorized',
});

const authorize = async (req, res, next) => {
    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
        return unauthorized(res);
    }

    if (!JWT_SECRET) {
        return next(new Error('JWT_SECRET is not configured'));
    }

    try {
        const decoded = jwt.verify(match[1], JWT_SECRET);
        if (!decoded || typeof decoded !== 'object' || typeof decoded.userId !== 'string') {
            return unauthorized(res);
        }

        const user = await User.findById(decoded.userId).select('+tokenVersion');
        if (!user || Number(decoded.tokenVersion ?? 0) !== Number(user.tokenVersion ?? 0)) {
            return unauthorized(res);
        }

        req.user = user;
        return next();
    } catch (error) {
        if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
            return unauthorized(res);
        }
        return next(error);
    }
};

export default authorize;
