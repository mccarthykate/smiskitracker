# Setting up sign-in (Firebase)

Sign-in lets people keep their Smiski collection in a Google account and see
it on any device. It uses Firebase, Google's free app backend. The free
("Spark") plan is plenty for this site, and you don't need to add a credit card.

Until it's set up, the site works as before and the sign-in box stays hidden.

## 1. Create the project

1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Create a project** (or **Add project**). Name it `smiskitracker`.
3. When asked about Google Analytics, turn it **off**, then **Create project**.

## 2. Turn on Google sign-in

1. In the left menu: **Build → Authentication → Get started**.
2. On the **Sign-in method** tab, choose **Google**, switch **Enable** on,
   pick your email as the support email, and **Save**.
3. Go to the **Settings** tab → **Authorized domains** → **Add domain**, and
   add `mccarthykate.github.io`.

## 3. Create the database

1. In the left menu: **Build → Firestore Database → Create database**.
2. Pick a location near you (for example `nam5 (United States)`). It can't
   be changed later.
3. Choose **Start in production mode** and **Create**.
4. Open the **Rules** tab, replace everything there with the contents of
   [`firestore.rules`](firestore.rules) from this project, and **Publish**.

## 4. Connect the website

1. Click the gear next to **Project Overview** → **Project settings**.
2. Under **Your apps**, click the web icon (`</>`). Name it `Smiski Tracker`
   and leave "Firebase Hosting" unticked. Click **Register app**.
3. Firebase shows a block of code containing `const firebaseConfig = { ... }`.
   Copy just the `{ ... }` part (apiKey, authDomain, projectId and so on).
4. In `app/www/firebase-config.js`, replace `null` with it:

   ```js
   window.SMISKI_FIREBASE = {
     apiKey: "...",
     authDomain: "smiskitracker-xxxx.firebaseapp.com",
     projectId: "smiskitracker-xxxx",
     storageBucket: "...",
     messagingSenderId: "...",
     appId: "..."
   };
   ```

5. Commit and push. The site republishes with a **Sign in with Google**
   button at the top of the menu.

These values are designed to be public; they only say which Firebase project
to talk to. What people can read or change is controlled by the rules from
step 3: each person can only see and edit their own collection.

## How it behaves

- Signing in is optional. Signed out, collections are saved in the browser only.
- The first time someone signs in on a device, whatever they'd already ticked
  there is merged into their account, so nothing is lost.
- While signed in, every change is saved to the account, and other devices
  signed in to the same account update by themselves.
- Signing out clears that browser's copy (it stays safe in the account), so a
  shared computer doesn't keep someone's list.
- **Delete my saved collection** removes the account's copy and signs out.

## Keeping an eye on it

- **Authentication → Users** lists who has signed in.
- **Firestore Database → Data** shows each saved collection under
  `collections`. Each document is named after a person's user id.
- **Usage and billing** shows how close you are to the free limits (50,000
  reads and 20,000 writes a day), which a fan site is unlikely to reach.
