import { setServers } from 'node:dns';
import mongoose from "mongoose";
import { DB_URI , MONGODB_DNS_SERVERS , NODE_ENV } from '../config/env.js';

let connectionPromise = null;

// Connect to MongoDB

const connectDatabase = async () => {
    if (mongoose.connection.readyState === 1) {
        return;
    }

    if (!DB_URI) {
        throw new Error('Please define the DB_URI environment variable inside .env.<development/production>.local');
    }

    if (!connectionPromise) {
        if (MONGODB_DNS_SERVERS?.length) {
            setServers(MONGODB_DNS_SERVERS);
        }

        connectionPromise = mongoose.connect(DB_URI).then(() => {
            console.log(`Connected to Database in ${NODE_ENV || 'development'} mode`);
        }).catch((error) => {
            connectionPromise = null;
            throw error;
        });
    }

    await connectionPromise;
};

export default connectDatabase;