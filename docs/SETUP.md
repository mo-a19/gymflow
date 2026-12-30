# GymFlow setup guide

Three parts. Do them in this order:

1. **Supabase**: the database and the logins
2. **Hostinger**: the website
3. **Stripe**: online payments (you can do this later)

You need Node 20 or newer on your computer, and this project folder.

**One rule:** secret keys (Supabase *secret* or *service_role*, Stripe `sk_…` and `whsec_…`) go only into Supabase, in part 3. Never put them in this folder, in the website, or in a chat.

---

## Part 1. Supabase

1. Log in at supabase.com and make a **new project** on the Free plan. Save the database password in a safe place.
2. Open **SQL Editor**. Run these files one by one, in this order. Copy everything in the file, paste it, press Run.
   - `supabase/migrations/0001_gymflow_schema.sql`
   - `supabase/migrations/0002_accounts_and_roles.sql`
   - `supabase/migrations/0003_qr_checkin.sql`
   - `supabase/migrations/0004_online_payments.sql`
   - `supabase/migrations/0005_member_and_trainer_pages.sql`
   - `supabase/migrations/0006_close_trigger_functions.sql`
3. Open **Authentication > URL Configuration**.
   - *Site URL*: your website, for example `https://yourdomain.com`
   - *Redirect URLs*: add `https://yourdomain.com/**`
4. Open **Authentication > Sign In / Providers > Email**. Keep "Confirm email" **on**. Set the shortest password to 8.
5. **Set up email sending.** Without this, members cannot finish their login. Supabase's own test emails only go to people in your Supabase team, and only 2 per hour.
   - Make a mailbox such as `no-reply@yourdomain.com`.
   - In Supabase open **Authentication > Emails > SMTP Settings**. Turn on custom SMTP. Fill in the mailbox address, its password, and the server name and port that your email provider shows.
6. Open **Project Settings > API**. Copy the **Project URL** and the **publishable** key (older projects call it **anon**). You need them in part 2.

Good to know: Supabase pauses a free project that nobody uses for about a week. You can start it again in the Supabase dashboard.

## Part 2. Hostinger

The website is only files, so any Hostinger web hosting plan works. No Node server is needed.

1. In this folder, copy `.env.example` to a new file called `.env.local`. Fill in:
   ```
   VITE_SUPABASE_URL=your Project URL
   VITE_SUPABASE_ANON_KEY=your publishable (anon) key
   ```
2. Build the website:
   ```
   npm install
   npm run build
   ```
   This makes a folder called `dist`.
3. In Hostinger open **File Manager** and go to `public_html`. If there is already a website in it, make a copy first.
4. Upload everything that is **inside** `dist` (not the folder itself). Make sure the file **`.htaccess`** is there too. It starts with a dot, so your computer may hide it. Without it, a page such as `/app/members` gives "not found" when you refresh.
5. Turn on the free **SSL** certificate for the domain. The camera for QR check-in works only on `https`.
6. Test it: open the website, press **Login > Create an account**, confirm the email, and give your gym a name and a logo. That login is now the **owner**.

To change the website later: build again and upload the new files.

### Give people a login
- **Staff:** Settings > Team > Invite staff. Send them the link.
- **Members:** open the member > Create invite link. Send them the link.

A link works once, for 7 days, and only for that email address.

## Part 3. Stripe

Do everything in Stripe **test mode** (sandbox) first.

1. In this folder, connect to your Supabase project and upload the two server functions. The project ID is the first part of your Project URL.
   ```
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-ID
   npx supabase functions deploy stripe-billing stripe-webhook
   ```
2. In Stripe open **Developers > Webhooks** and add an endpoint:
   - Address: `https://YOUR-PROJECT-ID.supabase.co/functions/v1/stripe-webhook`
   - Events:
     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `invoice.paid`
     - `invoice.payment_failed`
     - `customer.subscription.created`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
3. In Supabase open **Edge Functions > Secrets** and add these four:

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | Stripe > Developers > API keys > secret key |
   | `STRIPE_WEBHOOK_SECRET` | the signing secret of the endpoint you just made |
   | `STRIPE_GYM_ID` | your owner ID: Supabase > Authentication > Users > your user > User UID |
   | `SITE_URL` | `https://yourdomain.com` (no `/` at the end) |

4. In `.env.local` set `VITE_ONLINE_PAYMENTS=on`. Build and upload again (part 2, steps 2 to 4).
5. Test it as a member with Stripe's test card `4242 4242 4242 4242`, any future date and any CVC. Then check:
   - the payment is in GymFlow under Payments as **Online / Paid**
   - the membership date moved
   - the declined test card `4000 0000 0000 0002` does **not** change the membership
6. When all of this works, do steps 2 and 3 again with your **live** Stripe keys.

How it works:
- A plan of 1 month renews by itself every month until the member or the owner turns it off. Longer plans are one payment.
- Only Stripe's signed message changes a membership. Opening the "payment done" page does nothing by itself.
- Refunds are made in Stripe. They do **not** change the membership in GymFlow. Change the date by hand if you need to.
- One website takes online payments for one gym: the one in `STRIPE_GYM_ID`.

To switch online payment off: empty `VITE_ONLINE_PAYMENTS`, build and upload. Automatic renewals that already run must also be turned off, on the member's page or in Stripe.
