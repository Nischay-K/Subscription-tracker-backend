import { Router } from 'express';
import { signUp } from '../controllers/auth.controllers.js';
import {
    deleteUser,
    getCurrentUser,
    getUser,
    getUsers,
    updateUser,
} from '../controllers/user.controllers.js';
import authorize from '../middlewares/auth.middlewares.js';
import requireAdmin from '../middlewares/admin.middlewares.js';

const userRouter = Router();

userRouter.post('/', signUp);
userRouter.use(authorize);

userRouter.get('/me', getCurrentUser);
userRouter.get('/', requireAdmin, getUsers);
userRouter.get('/:id', getUser);
userRouter.put('/:id', updateUser);
userRouter.delete('/:id', deleteUser);

export default userRouter;
