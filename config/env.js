import { config } from 'dotenv';

config({path: `.env.${process.env.NODE_ENV || 'development'}.local`});

export const { 
    PORT , 
    NODE_ENV  , 
    DB_URI ,
    JWT_SECRET ,
    JWT_EXPIRES_IN,
    SERVER_URL,
    ARCJET_KEY,
    ARCJET_ENV,
    QSTASH_URL,
    QSTASH_TOKEN,
    QSTASH_CURRENT_SIGNING_KEY,
    QSTASH_NEXT_SIGNING_KEY,
    EMAIL_USER,
    EMAIL_PASSWORD,
    RESEND_API_KEY,
    EMAIL_FROM,
    CORS_ORIGIN
            } = process.env;


export const MONGODB_DNS_SERVERS = process.env.MONGODB_DNS_SERVERS
    ?.split(',')
    .map(server => server.trim())
    .filter(Boolean);