import { Router } from 'express';
import { QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY } from '../config/env.js';
import sendReminders from '../controllers/workflow.controllers.js';

const workflowRouter = Router();

workflowRouter.post('/subscription/reminder', (req, res, next) => {
    if (!QSTASH_CURRENT_SIGNING_KEY || !QSTASH_NEXT_SIGNING_KEY) {
        return res.status(503).json({
            success: false,
            error: 'QStash signature verification is not configured',
        });
    }

    return next();
}, sendReminders);

export default workflowRouter;