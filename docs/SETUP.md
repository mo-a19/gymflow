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
   - `supabase/migrations/0007_one_key_payments.sql`
   - `supabase/migrations/0008_gymflow_plans.sql`
3. Open **Authentication > URL Configuration**.
   - *Site URL*: your website, for example `https://yourdomain.com`
   - *Redirect URLs*: add `https://yourdomain.com/**`
4. Open **Authentication > Sign In / Providers > Email**. Keep "Confirm email" **on**. Set the shortest password to 8.
5. **Set up email sending.** Without this, members cannot finish their login and buyers get no welcome email. Supabase's own test emails only go to people in your Supabase team, and only 2 per hour.
   - Use a sending service such as Resend (no mailbox needed) or a mailbox such as `no-reply@yourdomain.com`.
   - In Supabase open **Authentication > Emails > SMTP Settings**. Turn on custom SMTP. Fill in the sender address, the user name, the password, and the server name and port that your provider shows.
   - Open **Templates** next to it and copy in the two emails for people who buy a plan. *Invite user*: subject `Your GymFlow account is ready`, text from `supabase/templates/welcome.html`. *Magic link*: subject `Your GymFlow plan is active`, text from `supabase/templates/plan-active.html`.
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
6. Test it: open the website, open `/login?form=signup`, create an account, confirm the email, and give your gym a name and a logo. That login is now the **owner** of the website: this first gym needs no GymFlow plan. Everybody after you chooses a plan and pays first.

To change the website later: build again and upload the new files.

### Give people a login
- **Staff:** Settings > Team > Invite staff. Send them the link.
- **Members:** open the member > Create invite link. Send them the link.

A link works once, for 7 days, and only for that email address.

## Part 3. Stripe

You need **one key**: the Stripe secret key. Start with the test key (`sk_test_…`).

1. Once only: upload the two server functions. The project ID is the first part of your Project URL.
   ```
   npx supabase login
   npx supabase functions deploy stripe-billing stripe-webhook --use-api --project-ref YOUR-PROJECT-ID
   ```
   If your project is older, also run `supabase/migrations/0007_one_key_payments.sql` and `0008_gymflow_plans.sql` in the SQL Editor.
2. In Supabase open **Edge Functions > Secrets** and add:

   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | Stripe > Developers > API keys > secret key |

That is all. The key goes into **Supabase**, not into your web hosting: the website is public, and everything in it can be read by visitors. You do not have to build or upload the website again.

3. Test it. Log in as a **member** (not as the owner) and press Pay. Use Stripe's test card `4242 4242 4242 4242`, any future date and any CVC. Then check:
   - the payment is in GymFlow under Payments as **Online / Paid**
   - the membership date moved
   - the declined test card `4000 0000 0000 0002` does **not** change the membership
4. For real money, replace the value with your **live** key (`sk_live_…`). First cancel every test subscription in Stripe (test mode), so no member still has a pretend renewal.

How it works:
- A plan of 1 month renews by itself every month until the member or the owner turns it off. Longer plans are one payment.
- At the first payment, the server makes the webhook in your Stripe account by itself. You see it in Stripe under Developers > Webhooks. If somebody switches it off, the next payment repairs it.
- Only Stripe can change a membership: for every message, the server reads the event back from Stripe with your key. Opening the "payment done" page does nothing by itself.
- Refunds are made in Stripe. They do **not** change the membership in GymFlow. Change the date by hand if you need to.
- One website takes online payments for one gym: the first gym that was made on it. Members of other gyms see that online payment is off.

### Selling GymFlow plans

The **Select plan** buttons on the home page use the same key. A visitor chooses Starter, Studio or Club, pays on Stripe, and gets the email "Your GymFlow account is ready" with a link to choose a password. Then the gym opens.

- The account is made only after Stripe confirms the payment. A refused card gives no account and no email.
- Prices, member limits and the texts are in one file: `supabase/functions/_shared/site-plans.ts`. After a change, upload the functions and the website again.
- Gyms that existed before you ran `0008_gymflow_plans.sql` stay free.
- Owners change plan, card or cancel in **Settings > GymFlow plan**. When a plan ends, the data stays and the gym is paused.
- With a test key everybody can "pay" with a test card and get an account. The order page says that payments are in test mode. Test plans stop by themselves about a week after their last paid month.
- If the email cannot be sent, the payment is kept and Stripe tries again for some days. The buyer can also use *Forgot password*.

To switch online payment off: first turn off the automatic renewals that already run (on the member's page or in Stripe), then remove `STRIPE_SECRET_KEY` in Supabase.

Not needed, but possible for special set-ups: `STRIPE_WEBHOOK_SECRET` (you made the webhook by hand and want to use its signing secret), `STRIPE_GYM_ID` (owner ID of another gym that should take the payments) and `SITE_URL` (always send people back to this address).
