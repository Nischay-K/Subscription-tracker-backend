const errorMiddleware = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || err.status || 500;
    let message = err.message || 'Internal server error';

    if (err.name === 'CastError') {
        statusCode = 404;
        message = 'Resource not found';
    } else if (err.code === 11000) {
        statusCode = 409;
        message = 'A record with that value already exists';
    } else if (err.name === 'ValidationError') {
        statusCode = 400;
        message = Object.values(err.errors).map((fieldError) => fieldError.message).join(', ');
    } else if (err.type === 'entity.parse.failed') {
        statusCode = 400;
        message = 'Request body contains invalid JSON';
    }

    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
        statusCode = 500;
    }

    if (statusCode >= 500) {
        console.error(err);
        message = 'Internal server error';
    }

    return res.status(statusCode).json({ success: false, error: message });
};

export default errorMiddleware;
