# Setting up accounts (Supabase)

Impromptu Studio works without accounts. When you complete these steps, a **Sign in** button appears in the top bar. People can then sign in with Google or Microsoft, or create an account with their email and a password. Their practice history, streaks, own questions, library changes and settings then follow them to any device.

Allow about 45 minutes. You only do this once.

> **Keys, in one line:** the **Project URL** and the **anon (public) key** go in `js/config.js`. They are designed to be public. **Never** put the `service_role` key, client secrets or your OpenAI key in any file in the repo.

---

## 1. Create the Supabase project (5 min)

1. Sign up at <https://supabase.com> and select **New project**. Pick the region closest to your users (for example Sydney) and set a database password (keep it somewhere safe).
2. When it's ready, open **Project Settings → API** (or **Connect**) and copy:
   - the **Project URL**, for example `https://abcdefghijkl.supabase.co`
   - the **anon / public** key (a long string starting `eyJ…`, or `sb_publishable_…` on newer projects).

## 2. Create the database table (2 min)

1. Open **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and select **Run**.

This creates one private row per user. Row-level security means each person can only ever read or change their own row. It also adds the **Delete my account** function.

## 3. Tell Supabase where the app lives (2 min)

Open **Authentication → URL Configuration**:

- **Site URL:** `https://damonrutherford.github.io/impromptu-studio/`
- **Redirect URLs:** add each of these:
  - `https://damonrutherford.github.io/impromptu-studio/`
  - `https://damonrutherford.github.io/impromptu-studio/?reset=1`
  - (if you also use the local server) `http://localhost:8787/` and `http://localhost:8787/?reset=1`

## 4. Email and password sign-up (5 min)

Open **Authentication → Sign In / Providers → Email**:

- Keep **Enable email provider** and **Confirm email** switched on (recommended).
- Set the minimum password length to **8** to match the app.

Supabase's built-in email sender is only for testing and allows very few emails per hour. Before you invite real users, open **Authentication → Emails → SMTP Settings** and connect a sender such as Resend, Postmark or Amazon SES. Then you can tidy the wording of the *Confirm signup* and *Reset password* emails under **Emails → Templates**.

> Confirmation and reset links work in the **same browser** the person signed up or asked from. If someone opens the link on another device, their email is still confirmed. The app then asks them to sign in.

## 5. Google (10 min)

1. Go to <https://console.cloud.google.com>, then create or select a project.
2. Open **Google Auth Platform**:
   - **Branding:** app name *Impromptu Studio*, support email, and optionally a logo.
   - **Audience:** select **External**. While testing, add your own Google address as a test user. Publish the app when you're ready for everyone.
   - **Data Access:** add the `openid` scope. Email and profile are included by default.
3. In **Clients**, select **Create client** and choose **Web application**:
   - **Authorized JavaScript origins:** `https://damonrutherford.github.io`
   - **Authorized redirect URIs:** the callback URL shown in Supabase under **Authentication → Providers → Google**. It looks like `https://abcdefghijkl.supabase.co/auth/v1/callback`.
4. Copy the **Client ID** and **Client secret** into Supabase (**Providers → Google**), switch it on and save.

## 6. Microsoft (10 min)

1. Go to <https://portal.azure.com> and open **Microsoft Entra ID → App registrations → New registration**.
   - **Name:** Impromptu Studio
   - **Supported account types:** *Accounts in any organizational directory and personal Microsoft accounts* (this lets both work/school and Outlook/Hotmail/Xbox accounts sign in).
   - **Redirect URI:** platform **Web**, value `https://abcdefghijkl.supabase.co/auth/v1/callback` (your project's callback).
2. Copy the **Application (client) ID** from the overview.
3. Go to **Certificates & secrets → New client secret** and choose an expiry. Copy the **Value** (not the Secret ID). Put the expiry date in your calendar, because sign-in stops working when it lapses.
4. Recommended: under **Manifest**, add the optional claim `xms_edov` (to `idToken` and `accessToken`) and `email` (to `idToken`). This lets Supabase confirm the email is verified.
5. In Supabase (**Providers → Azure**), paste the client ID and secret. Leave the tenant URL as the default (`https://login.microsoftonline.com/common`). Switch it on and save.

## 7. Turn it on in the app (1 min)

In `js/config.js`, fill in:

```js
accounts: {
  supabaseUrl: 'https://abcdefghijkl.supabase.co',
  supabaseAnonKey: 'eyJ...your anon key...',
  providers: ['google', 'azure']
},
```

Upload `js/config.js` to GitHub. Within a minute or two, the **Sign in** button appears on the site.

## 8. Apple (later)

Sign in with Apple needs a paid **Apple Developer Program** membership. When you have one:

1. In **Certificates, Identifiers & Profiles**, set up an App ID with *Sign in with Apple*. Then create a **Services ID** for the website, with domain `damonrutherford.github.io` and the Supabase callback URL as the return URL.
2. Create a *Sign in with Apple* **key** (.p8).
3. In Supabase (**Providers → Apple**), enter the Services ID, Team ID, Key ID and key, as Supabase's Apple guide describes. Apple's secret expires every 6 months and must be renewed.
4. Add `'apple'` to `providers` in `js/config.js`. The **Continue with Apple** button then appears.

## Optional: only signed-in users can use the server's AI key

If you run `server.js` with your own OpenAI key, you can stop strangers from using it. Start the server with these settings:

```
SUPABASE_URL=https://abcdefghijkl.supabase.co
SUPABASE_ANON_KEY=eyJ...
REQUIRE_SIGN_IN_FOR_AI=true
```

Signed-in users then get AI feedback, and their hourly limit follows their account rather than their network. People who add their own key in Settings can still use AI without signing in.

## What is stored, and where

| On the device (always) | In the account (when signed in) | Never uploaded |
|---|---|---|
| Everything the app needs to run offline | Practice and drill history, streaks, your own questions and decks, library additions and hidden items, settings | Personal AI key, this device's VR board position, seated-VR choice and AI spending cap, recordings |

When someone signs out, their progress is removed from that device, so the next person starts fresh. Their progress is still safe in their account. **Download my data** (in the account panel) saves everything as a JSON file. **Delete my account** removes the account and its data permanently.
