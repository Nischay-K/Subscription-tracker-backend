// Use npx express-generator --no-view --git ./ -> This helps to (--no-view) create only the backend part ignoring the frontend part that are not necessary for this respective project 

// npm install --save-dev nodemon -> Used to save the Dev dependency and the nodemon helps to restart the server whenever we make changes in the codebase!!!

// console.log(`Server running successfully on http://localhost:${PORT}`)
// If we use npm start -> we need to use it as many times as the code changes!! -> avoid this
// If we use the npm run dev -> it automatically changes the server without ruunning the npm start over and over again!!

// Downloading the Eslint using -> npx eslint --init
// installing the dotenv using -> npm install dotenv -> so that we can store the confidential informations such as the API keys, auth keys/tokens that need not to be pushed to the GitHub!!

// From here the program starts :)!!

import express from 'express';
import morgan from 'morgan';

import { CORS_ORIGIN, NODE_ENV, PORT } from './config/env.js';
import userAuthRouter from './routes/users.routes.js';
import subRouter from './routes/subscriptions.routes.js';
import authRouter from './routes/auth.routes.js';
import connectDatabase from './database/mongodb.js';
import errorMiddleware from './middlewares/error.middlewares.js';
import cookieParser from 'cookie-parser';
import arcjetMiddleware from './middlewares/arcjet.middlewares.js';
import workflowRouter from './routes/Workflow.routes.js';
import { buildOpenApiSpec, swaggerUiHtml } from './utils/openapi.js';

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = CORS_ORIGIN
    ?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (allowedOrigins?.length && requestOrigin) {
        if (allowedOrigins.includes('*')) {
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        } else if (allowedOrigins.includes(requestOrigin)) {
            res.setHeader('Access-Control-Allow-Origin', requestOrigin);
            res.setHeader('Vary', 'Origin');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        }
    }

    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }

    return next();
});

// Built-in Middlewares of Express.js
if (NODE_ENV !== 'test') {
    app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev'));
}
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser()); //This reads the cookies from incoming requests so your app can store user data 
app.use(arcjetMiddleware);
app.get('/api-docs.json', (req, res) => {
    const serverUrl = `${req.protocol}://${req.get('host')}`;
    res.status(200).json(buildOpenApiSpec(serverUrl));
});
app.get('/api-docs', (_req, res) => {
    res.status(200).type('html').send(swaggerUiHtml);
});
app.get('/', (req, res) => {
    res.send('Welcome to the Subscription API!!');
});
app.use('/api/v1', async (_req, _res, next) => {
    try {
        await connectDatabase();
        return next();
    } catch (error) {
        return next(error);
    }
});
// AND these do not clash with each other by any ways!! 
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userAuthRouter);
app.use('/api/v1/subscriptions', subRouter);
app.use('/api/v1/workflows' , workflowRouter);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: `Route ${req.method} ${req.originalUrl} not found`,
    });
});

app.use(errorMiddleware);

if (process.env.VERCEL !== '1') {
    try {
        await connectDatabase();
        const port = PORT || 5500;

        app.listen(port, () => {
            console.log(`Subscription Tracker API is running on http://localhost:${port}`);
        });
    } catch (error) {
        console.error('Failed to start Subscription Tracker API:', error);
        process.exitCode = 1;
    }
}

export default app;