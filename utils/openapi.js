const idParam = {
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'string' },
    description: 'MongoDB ObjectId',
};

const paginationParams = [
    {
        name: 'page',
        in: 'query',
        schema: { type: 'integer', minimum: 1, default: 1 },
    },
    {
        name: 'limit',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
    },
];

const bearerSecurity = [{ bearerAuth: [] }];

export const buildOpenApiSpec = (serverUrl) => ({
    openapi: '3.0.3',
    info: {
        title: 'SubDub — Subscription Tracker API',
        version: '1.0.0',
        description:
            'RESTful API for managing recurring subscriptions, upcoming renewal alerts, user accounts, and Upstash QStash email reminder workflows.',
    },
    servers: [
        {
            url: serverUrl,
            description: 'Current server',
        },
    ],
    tags: [
        { name: 'Health', description: 'Service status' },
        { name: 'Auth', description: 'Registration, login, and token revocation' },
        { name: 'Users', description: 'User profile & admin management' },
        { name: 'Subscriptions', description: 'Subscription CRUD, renewals & cancellations' },
        { name: 'Workflows', description: 'Upstash QStash reminder webhook' },
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
            },
        },
        schemas: {
            SignUpRequest: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                    name: { type: 'string', minLength: 2, maxLength: 50, example: 'Alex Rivera' },
                    email: { type: 'string', format: 'email', example: 'alex@example.com' },
                    password: { type: 'string', minLength: 6, example: 'password123' },
                },
            },
            SignInRequest: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                    email: { type: 'string', format: 'email', example: 'alex@example.com' },
                    password: { type: 'string', example: 'password123' },
                },
            },
            UpdateUserRequest: {
                type: 'object',
                properties: {
                    name: { type: 'string', minLength: 2, maxLength: 50 },
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', minLength: 6 },
                },
            },
            SubscriptionCreateRequest: {
                type: 'object',
                required: ['name', 'price', 'frequency', 'category', 'paymentsMethod', 'startDate'],
                properties: {
                    name: { type: 'string', minLength: 2, maxLength: 100, example: 'Netflix' },
                    price: { type: 'number', minimum: 0.01, example: 15.99 },
                    currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'], default: 'USD' },
                    frequency: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly'] },
                    category: {
                        type: 'string',
                        enum: [
                            'sports',
                            'news',
                            'entertainment',
                            'lifestyle',
                            'technology',
                            'finance',
                            'politics',
                            'others',
                        ],
                    },
                    paymentsMethod: {
                        type: 'string',
                        enum: ['CreditCard', 'PayPal', 'Stripe', 'Others'],
                    },
                    startDate: { type: 'string', format: 'date-time', example: '2026-12-01T00:00:00.000Z' },
                    renewalDate: {
                        type: 'string',
                        format: 'date-time',
                        description: 'Optional; auto-calculated from startDate and frequency if omitted.',
                    },
                },
            },
            SubscriptionUpdateRequest: {
                type: 'object',
                properties: {
                    name: { type: 'string', minLength: 2, maxLength: 100 },
                    price: { type: 'number', minimum: 0.01 },
                    currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
                    frequency: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'yearly'] },
                    category: {
                        type: 'string',
                        enum: [
                            'sports',
                            'news',
                            'entertainment',
                            'lifestyle',
                            'technology',
                            'finance',
                            'politics',
                            'others',
                        ],
                    },
                    paymentsMethod: {
                        type: 'string',
                        enum: ['CreditCard', 'PayPal', 'Stripe', 'Others'],
                    },
                    startDate: { type: 'string', format: 'date-time' },
                    renewalDate: { type: 'string', format: 'date-time' },
                },
            },
        },
    },
    paths: {
        '/': {
            get: {
                tags: ['Health'],
                summary: 'API status message',
                responses: {
                    200: { description: 'Welcome message' },
                },
            },
        },
        '/api/v1/auth/sign-up': {
            post: {
                tags: ['Auth'],
                summary: 'Register a new user',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SignUpRequest' },
                        },
                    },
                },
                responses: {
                    201: { description: 'User created with JWT token' },
                    400: { description: 'Validation error' },
                    409: { description: 'Email already exists' },
                },
            },
        },
        '/api/v1/auth/sign-in': {
            post: {
                tags: ['Auth'],
                summary: 'Sign in with email and password',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SignInRequest' },
                        },
                    },
                },
                responses: {
                    200: { description: 'Signed in with JWT token' },
                    401: { description: 'Invalid credentials' },
                },
            },
        },
        '/api/v1/auth/sign-out': {
            post: {
                tags: ['Auth'],
                summary: 'Sign out and revoke existing JWTs',
                security: bearerSecurity,
                responses: {
                    200: { description: 'Signed out' },
                    401: { description: 'Unauthorized' },
                },
            },
        },
        '/api/v1/users': {
            post: {
                tags: ['Users'],
                summary: 'Create a user account (public sign-up alias)',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SignUpRequest' },
                        },
                    },
                },
                responses: {
                    201: { description: 'User created' },
                },
            },
            get: {
                tags: ['Users'],
                summary: 'List all users (admin only)',
                security: bearerSecurity,
                parameters: paginationParams,
                responses: {
                    200: { description: 'Paginated user list' },
                    403: { description: 'Admin access required' },
                },
            },
        },
        '/api/v1/users/me': {
            get: {
                tags: ['Users'],
                summary: 'Get authenticated user profile',
                security: bearerSecurity,
                responses: {
                    200: { description: 'Current user' },
                },
            },
        },
        '/api/v1/users/{id}': {
            get: {
                tags: ['Users'],
                summary: 'Get user by ID (self or admin)',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'User details' },
                    403: { description: 'Forbidden' },
                    404: { description: 'Not found' },
                },
            },
            put: {
                tags: ['Users'],
                summary: 'Update user profile (self or admin)',
                security: bearerSecurity,
                parameters: [idParam],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/UpdateUserRequest' },
                        },
                    },
                },
                responses: {
                    200: { description: 'Updated user' },
                    403: { description: 'Forbidden' },
                },
            },
            delete: {
                tags: ['Users'],
                summary: 'Delete user and all subscriptions (self or admin)',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'Account deleted' },
                    403: { description: 'Forbidden' },
                },
            },
        },
        '/api/v1/subscriptions': {
            get: {
                tags: ['Subscriptions'],
                summary: "List current user's subscriptions",
                security: bearerSecurity,
                parameters: paginationParams,
                responses: {
                    200: { description: 'Paginated subscriptions' },
                },
            },
            post: {
                tags: ['Subscriptions'],
                summary: 'Create a subscription and schedule reminder workflow',
                security: bearerSecurity,
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SubscriptionCreateRequest' },
                        },
                    },
                },
                responses: {
                    201: { description: 'Subscription created' },
                },
            },
        },
        '/api/v1/subscriptions/upcoming-renewals': {
            get: {
                tags: ['Subscriptions'],
                summary: 'List active subscriptions renewing within 7 days',
                security: bearerSecurity,
                parameters: paginationParams,
                responses: {
                    200: { description: 'Upcoming renewals' },
                },
            },
        },
        '/api/v1/subscriptions/user/{id}': {
            get: {
                tags: ['Subscriptions'],
                summary: 'List subscriptions for a user (self or admin)',
                security: bearerSecurity,
                parameters: [idParam, ...paginationParams],
                responses: {
                    200: { description: 'User subscriptions' },
                    403: { description: 'Forbidden' },
                },
            },
        },
        '/api/v1/subscriptions/{id}': {
            get: {
                tags: ['Subscriptions'],
                summary: 'Get a subscription by ID',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'Subscription details' },
                    404: { description: 'Not found' },
                },
            },
            put: {
                tags: ['Subscriptions'],
                summary: 'Update a subscription',
                security: bearerSecurity,
                parameters: [idParam],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/SubscriptionUpdateRequest' },
                        },
                    },
                },
                responses: {
                    200: { description: 'Subscription updated' },
                },
            },
            delete: {
                tags: ['Subscriptions'],
                summary: 'Delete a subscription',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'Subscription deleted' },
                },
            },
        },
        '/api/v1/subscriptions/{id}/cancel': {
            put: {
                tags: ['Subscriptions'],
                summary: 'Cancel a subscription',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'Subscription cancelled' },
                    409: { description: 'Already cancelled' },
                },
            },
        },
        '/api/v1/subscriptions/{id}/renew': {
            put: {
                tags: ['Subscriptions'],
                summary: 'Roll over subscription to the next billing cycle and schedule reminders',
                security: bearerSecurity,
                parameters: [idParam],
                responses: {
                    200: { description: 'Subscription renewed' },
                    409: { description: 'Cannot renew a cancelled subscription' },
                },
            },
        },
        '/api/v1/workflows/subscription/reminder': {
            post: {
                tags: ['Workflows'],
                summary: 'Upstash QStash durable renewal reminder webhook',
                responses: {
                    200: { description: 'Workflow step processed' },
                    503: { description: 'QStash signing keys not configured' },
                },
            },
        },
    },
});

export const swaggerUiHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SubDub API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: '/api-docs.json',
      dom_id: '#swagger-ui',
      persistAuthorization: true,
    });
  </script>
</body>
</html>`;
