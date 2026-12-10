# Hisaabio

Offline expense tracker and splitter for shared living. Track who paid, split bills fairly, and settle up. Everything is stored on your own device: no login, no server, no ads, no tracking.

```
APK/          → Hisaabio.apk — install this on your Android phone
Android/      → Android app project (Capacitor), used to build the APK
Web/          → web app source code (React + TypeScript) — runs on PC and phone browsers
README.md     → this file
```

---

## 1. Install on Android (APK)

1. Copy `APK/Hisaabio.apk` to your phone (USB, Google Drive, WhatsApp to yourself, etc.).
2. Open it on the phone. If Android asks, allow **Install unknown apps** for the app you opened it from (Files, Chrome, Drive…).
3. Tap **Install**, then open **Hisaabio**. A short launch animation plays on each fresh start (tap to skip).

The app is fully offline. All web code is inside the APK, so it never needs the internet.

> **Uninstalling the app deletes its data.** Save a backup file first (Settings → Save backup file).

## 2. Run on your PC (Chrome or Edge)

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
cd Web
npm install
npm run dev
```

Open **http://localhost:5173** in Chrome or Edge.

To use it like an installed app on the PC, run the production version and install it from the browser:

```bash
npm run build
npm run preview          # → http://localhost:4173
```

In Chrome or Edge, click the **Install** icon in the address bar (or menu ⋮ → *Install Hisaabio*). After the first load it also works offline.

## 3. Open the PC version on your phone (optional)

The APK is the easiest way to use the app on Android. To test the web version on a phone instead:

**Same Wi-Fi, quick look (no offline, no install):**

```bash
cd Web
npm run dev:host         # prints a Network URL such as http://192.168.1.20:5173
```

On the phone, open that Network URL in Chrome. Everything works, but browsers only allow offline mode and **Install app** on **HTTPS or localhost**, so a plain `http://192.168.x.x` address can't be installed.

**Installable PWA on the phone (any one of these):**

- **USB port forwarding:** connect the phone by USB with USB debugging on. On the PC, open `chrome://inspect/#devices`, choose **Port forwarding**, and add `4173 → localhost:4173`. Run `npm run preview` and open `http://localhost:4173` on the phone. It counts as localhost, so Install and offline mode work.
- **Free HTTPS hosting:** run `npm run build` and upload the `Web/dist` folder to any static HTTPS host, such as Netlify Drop (drag and drop), GitHub Pages or Cloudflare Pages. Open the HTTPS link on the phone, then use menu ⋮ → **Install app**. The build uses relative paths, so it works from a sub-folder too.

## 4. Move data between PC and phone

The PC browser, the phone browser and the Android app each keep their **own separate database**. Nothing syncs automatically, so use a backup file:

1. On the device that has your data, go to **Settings → Save backup file**.
   - PC: a file such as `hisaabio-backup-2026-10-22-1830.json` is downloaded.
   - Android app: the share sheet opens. Save it to Files or Drive, or send it to yourself.
2. Copy that `.json` file to the other device.
3. On the other device, go to **Settings → Load backup file** and pick the file.
4. Check the numbers (people, expenses and payments) and tap **Yes, load it**.

The file is checked first. It then **replaces** the data on that device in one step, and if anything is wrong nothing is changed. Before replacing, you can keep the current data with **Save current data first**.

Tip: pick one device as your main one, and re-export after making changes.

## 5. Using the app

| Screen | What it does |
|---|---|
| **Home** | Your balance (all time), what you need to pay and will get, total spent, what you paid vs. your own part, weekly and monthly spending chart |
| **Add expense** | Title, amount, date and time, notes, who paid, who shares it. Split **equally**, by **amount** or by **percentage**, with a live preview. In the Android app, saving a new expense returns to Home |
| **History** | Every bill and payback. Switch between **All / Bills / Paybacks**, search, filter (dates, who paid, person, split type for bills), sort, 20 per page. Tap a bill to view, edit or delete it, or a payback to edit or cancel it. **Excel** downloads exactly what you see: one file with 2 sheets, *Bills* and *Paybacks* |
| **Settle Up** | Who needs to pay whom. **Mark as paid** saves full or part payments. **Payments done** lets you view, edit or cancel payments |
| **People** | Add people by name (the same name can't be added twice), change names, and open each person's page with what they paid, their part, balance and history |
| **Settings** | Theme, backup file (save / load), storage used (MB), history of changes, delete all data |

**YOU** is created automatically on first launch. Names can be changed at any time because every person has a permanent internal ID, so history never breaks.

### How the numbers work

- **Paid**: bills you paid at the counter, including other people's portions.
- **Share**: what your own part cost (your real spending).
- **Net balance** = paid − share, adjusted by recorded payments. Positive means you get money back; negative means you owe.
- Amounts are stored as whole **paise**, so there are no rounding errors. In an equal split, leftover paise go to the payer first, so ₹100 ÷ 3 = ₹33.34 + ₹33.33 + ₹33.33. Shares always add up exactly to the total.

### Settle Up

- **Fewest payments (default):** money owed both ways cancels out and balances are netted across everyone, so each person sees just the final amount to pay and to whom, with the fewest payments. If User 1 owes User 2 ₹100 and User 2 owes User 1 ₹50, you see only **User 1 → User 2 ₹50**. Every person's net balance is preserved exactly.
- **Person by person:** one amount for each pair of people who share expenses.
- **Payments marked “Not paid yet” are only reminders.** Totals change only when you tap **Mark as paid** and save a payment (full or part, any payer and receiver, with date and time).
  - A payment against a suggestion reduces only that suggestion; other people's suggestions stay the same.
  - Double taps and identical repeat payments are blocked or flagged.
  - Expenses are never modified by payments.
  - Edit or delete an expense and all balances recalculate; recorded payments stay in the history.

## 6. Rebuild the APK

Requires JDK 21 and the Android SDK (platform 36). Android Studio installs both. Point `JAVA_HOME` at JDK 21, for example `set JAVA_HOME=C:\Program Files\Android\openjdk\jdk-21.0.8` or Android Studio's `jbr` folder.

The Android app is built from the web code, so the build starts in `Web`:

```bash
cd Web
npm install
npm run apk
```

`npm run apk` does three things:

1. Builds the web app.
2. Copies it into `Android/app/src/main/assets/public`.
3. Runs Gradle in `Android`.

The signed APK is written to `Android/app/build/outputs/apk/release/app-release.apk`. Copy it to `APK/Hisaabio.apk`.

- You can also open the `Android` folder in Android Studio, after running `npm install` and `npm run android:sync` in `Web` once.
- It is signed with `Android/app/hostelsplit-release.jks`; the password is in `Android/keystore.properties`.
- **Keep both files.** Android only installs an update over the existing app (keeping its data) if it is signed with the same key.
- If the SDK isn't found, set `sdk.dir` in `Android/local.properties` or the `ANDROID_HOME` environment variable.
- After changing the logo source (`scripts/logo.mjs`), regenerate the icons with `npm run icons` (web) and `npm run android:assets` (Android).

## 7. Tests

```bash
cd Web
npm test                 # unit tests: splits, rounding, balances, settlements, filters, backup, database
npm run build
npm run test:e2e         # full browser tests in Microsoft Edge, desktop and phone sizes
```

The browser tests cover:

- first launch
- users and duplicate names
- all three split methods
- the unsaved-changes guard
- suggestions vs. recorded payments, partial and double-click payments
- edit and delete recalculation
- persistence after reload
- History filters, paging, and the 2-sheet Excel download
- export → clear → import
- offline loading
- the PWA manifest and icons
- layout at phone and desktop sizes

Set `PW_CHANNEL=chrome` to run them in Chrome instead.

## 8. Project structure

`Web/`:

```
src/
  lib/          money (paise), split, balances & settlement plan, dates, filters, backup, Excel (.xlsx) export
  db/           IndexedDB schema (Dexie) and all transactional reads/writes
  hooks/        live data, theme, settlement view, PWA helpers
  components/   layout, dialogs, toasts, chart, payment dialog, UI kit
  pages/        Home (Dashboard.tsx), History (Expenses.tsx), Expense form/detail, Settle Up (Settlements.tsx), People (Users.tsx), person detail, Settings
  styles/       design system (light and dark themes, animations)
public/         logo, favicon, PWA icons
scripts/        logo source, icon generators
tests/          unit tests (Vitest)
e2e/            browser tests (Playwright)
```

`Android/` is the Capacitor Android project. It wraps the built web app in a native WebView, adds the Android launcher icons and splash screen, and holds the signing key.

Tech: React 19, TypeScript, Vite, Dexie (IndexedDB), vite-plugin-pwa (Workbox service worker), and Capacitor (Android).

## 9. Privacy and storage

- Data lives only in the browser or app storage on each device (IndexedDB). It is never uploaded anywhere.
- The following erase local data:
  - clearing browser data
  - uninstalling the app or browser
  - private or incognito windows

  Save a backup file regularly.
- **Settings → Delete all data** deletes everything after you type `DELETE` to confirm.

---

© 2026 Manthan Patel. All rights reserved.
