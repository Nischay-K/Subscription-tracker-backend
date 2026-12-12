import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
    name: {
            type: String,
            required: [true , 'User Name is required!'],
            trim: true,
            minLength: 2,
            maxLength: 50,
    },
    email: {
        type: String,
        required: [true , 'User Email is required!'],
        unique: true,
        trim: true,
        minLength: 5,
        maxLength: 255,
        lowercase: true,
        match: [/^\S+@\S+\.\S+$/ , 'Please provide a valid email address'],
    },
    password: {
        type: String,
        required: [true , 'User Password is required!'],
        minLength: 6,
        select: false,
    },
    role: {
        type: String,
        enum: ['user', 'admin'],
        default: 'user',
    },
    tokenVersion: {
        type: Number,
        default: 0,
        select: false,
    }
} , {
    timestamps: true,
    toJSON: {
        transform(_document, result) {
            delete result.password;
            delete result.tokenVersion;
            delete result.__v;
            return result;
        },
    },
});

const User = mongoose.model('User' , userSchema);

export default User;