import arcjet, { shield, detectBot, tokenBucket } from "@arcjet/node";
import { ARCJET_KEY } from './env.js'

const aj = arcjet({
  key: ARCJET_KEY,
  characteristics: ["ip.src"],
  rules: [
    // Shield protects your app from common attacks e.g. SQL injection
    shield({ mode: "LIVE" }),
    // Log bot traffic without blocking legitimate REST API clients (curl, Postman, mobile apps)
    detectBot({
      mode: "DRY_RUN",
      allow: [ "CATEGORY:SEARCH_ENGINE" ],
    }),
    // Create a token bucket rate limit. Other algorithms are supported 
    tokenBucket({
      mode: "LIVE",
      refillRate: 5, // Refill 5 tokens per interval
      interval: 10, // Refill every 10 seconds
      capacity: 10, // Bucket capacity of 10 tokens
    }),
  ],
});

export default aj;