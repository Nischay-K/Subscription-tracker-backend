import dayjs from 'dayjs';
import { createRequire } from 'module';
import Subscription from '../models/Subscription.model.js';
import { sendReminderEmail } from '../utils/send-email.js';

const require = createRequire(import.meta.url);
const { serve } = require('@upstash/workflow/express');


const REMINDERS = [7 , 5 , 2 , 1]

const sendReminders = serve(async (context) => {
    const { subscriptionId } = context.requestPayload || {};
    if (!subscriptionId) return;

    const subscription = await fetchSubscription(context, subscriptionId);
    if (!subscription || subscription.status !== 'active') return;

    const renewalDate = dayjs(subscription.renewalDate);
    // Capture start time in a durable step so replays take the exact same branches.
    const startedAt = await context.run('get workflow start time', () => Date.now());
    const startTime = dayjs(startedAt);

    if (renewalDate.isBefore(startTime)) {
        console.log(`Renewal Date has passed for Subscription ${subscriptionId}. Stopping workflow.`);
        return;
    }

    for (const daysBefore of REMINDERS) {
        const reminderDate = renewalDate.subtract(daysBefore, 'days');
        const label = `${daysBefore} days before reminder`;

        if (reminderDate.isAfter(startTime)) {
            await sleepUntilReminder(context, `Reminder ${daysBefore} days before`, reminderDate);
            await triggerReminder(context, label, subscriptionId, subscription.renewalDate);
        } else if (startTime.isSame(reminderDate, 'day')) {
            await triggerReminder(context, label, subscriptionId, subscription.renewalDate);
        }
    }
});



const fetchSubscription = async (context , subscriptionId) => {
    return await context.run('get subscription' , async () => {
        return Subscription.findById(subscriptionId).populate('user' , 'name email');
    }) 
};

const sleepUntilReminder = async (context , label , date) => {
    console.log(`Sleeping until ${label} reminder at ${date}`);
    await context.sleepUntil(label , date.toDate());
};

const triggerReminder = async (context, label, subscriptionId, expectedRenewalDate) => {
    return await context.run(label, async () => {
        const latest = await Subscription.findById(subscriptionId).populate('user', 'name email');
        if (
            !latest ||
            latest.status !== 'active' ||
            !latest.user?.email ||
            new Date(latest.renewalDate).getTime() !== new Date(expectedRenewalDate).getTime()
        ) {
            console.log(`Skipping ${label} reminder: subscription is missing, inactive, or rescheduled.`);
            return;
        }

        console.log(`Triggering ${label} reminder`);
        //send email, SMS , push notifications
        await sendReminderEmail({
            to: latest.user.email,
            type: label,
            subscription: latest,
        });
    });
};


export default sendReminders;