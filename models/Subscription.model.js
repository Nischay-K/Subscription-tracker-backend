import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true , 'Subscription name is required!'],
        trim: true,
        minLength: 2,
        maxLength: 100,
    },
    price: {
        type: Number,
        required: [true , 'Subscription price is required!'],
        min: [0.01 , 'Price must be greater than 0!'],
    },
    currency: {
        type: String,
        enum: ['USD' , 'EUR' , 'GBP'],
        default: 'USD',
    },
    frequency: {
        type: String,
        enum: ['daily' , 'weekly' , 'monthly' , 'yearly'],
        required: [true, 'Subscription frequency is required!'],
    },
    category: {
        type: String,
        enum: ['sports' , 'news' , 'entertainment' , 'lifestyle' , 'technology' , 'finance' , 'politics' , 'others'],
        required: [true , 'Select one category!!'],
    },
    paymentsMethod: {
        type: String,
        enum: ['CreditCard' , 'PayPal' , 'Stripe' , 'Others'],
        required: [true , 'Select a payment option!'],
        trim: true,
    },
    status: {
        type: String,
        enum: ['active' , 'cancelled' , 'expired'],
        default: 'active',
    },
    startDate: {
        type: Date,
        required: true,
        validate: {
            validator: (value) => value <= new Date(),
            message: 'Start date must be in past', 
        }
    },
    renewalDate: {
        type: Date,
        required: true,
        validate: {
            validator: function (value) {
                return value > this.startDate;
            },
            message: 'Renewal Date must be after the start date', 
        }
    },
    user: {
        type: mongoose.Schema.Types.ObjectId, //Accepts the user information -> Referring to other                                  models also!!
        ref: 'User',
        required: true,
        index: true,
    },
} , {timestamps: true});

// Auto-calculates the renewal date if missing!!
subscriptionSchema.pre('validate', function () {
    if (!this.renewalDate && this.startDate && this.frequency) {
        const renewalPeriod = {
            daily: 1,
            weekly: 7,
            monthly: 30,
            yearly: 365,
        };
        const days = renewalPeriod[this.frequency];
        if (days) {
            this.renewalDate = new Date(this.startDate);
            this.renewalDate.setDate(this.renewalDate.getDate() + days);
        }
    }
    if (this.renewalDate && this.renewalDate < new Date() && this.status === 'active') {
        this.status = 'expired';
    }
});

const Subscription = mongoose.model('Subscription' , subscriptionSchema);

export default Subscription;