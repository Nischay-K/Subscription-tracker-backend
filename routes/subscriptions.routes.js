import { Router } from 'express';
import authorize from '../middlewares/auth.middlewares.js';
import {
    cancelSubscription,
    createSubscription,
    deleteSubscription,
    getSubscription,
    getSubscriptions,
    getUpcomingRenewals,
    getUserSubscriptions,
    updateSubscription,
} from '../controllers/subscription.controllers.js';

const subRouter = Router();

subRouter.use(authorize);

subRouter.get('/', getSubscriptions);
subRouter.get('/upcoming-renewals', getUpcomingRenewals);
subRouter.get('/user/:id', getUserSubscriptions);
subRouter.get('/:id', getSubscription);
subRouter.post('/', createSubscription);
subRouter.put('/:id', updateSubscription);
subRouter.delete('/:id', deleteSubscription);
subRouter.put('/:id/cancel', cancelSubscription);

export default subRouter;
