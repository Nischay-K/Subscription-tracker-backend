import aj from '../config/arcjet.js';
import { ARCJET_KEY } from '../config/env.js';

const publicDocsPaths = new Set(['/', '/api-docs', '/api-docs.json']);

const arcjetMiddleware = async (req , res , next) => {
    if (
        !ARCJET_KEY ||
        ((req.method === 'GET' || req.method === 'HEAD') && publicDocsPaths.has(req.path)) ||
        req.path.startsWith('/api/v1/workflows')
    ) {
        return next();
    }

    try {
        const decision = await aj.protect(req , { requested: 1});

        if (decision.isDenied()) {
            if (decision.reason.isRateLimit()) return res.status(429).json({ error : "Rate Limit Exceeded"});
            if (decision.reason.isBot()) return res.status(403).json({ error : "Bot Detected"});

            return res.status(403).json({ error : 'Access Denied '});
        }
        next();
    } catch (error) {
        console.error('Arcjet middleware error:', error);
        next();
    }
}

export default arcjetMiddleware;