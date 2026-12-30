# Glass Calendar: a shared weekly planner for two

![Week view with events, tasks and a small month calendar over a blurred lake landscape](docs/week.jpg)

## Hi, I'm Nickolas 👋

I'm a systems engineer. I build websites, web systems and applications.

This project is a calendar app for Windows and Android that I made as a gift for someone who loves planning the week.

---

## About the project

Most calendars are built for work. This one is built for two people who share a life: each person keeps a private calendar, and both see a third one called "Juntos" (Together).

The goal was an app that opens fast, answers every tap right away and is pleasant to look at. Data is stored on the device first and synced in the background, so the app also opens and works without internet.

The interface is in Spanish.

### Screens

| Screen | What it does |
| --- | --- |
| Calendar | Day, week, month and agenda views. Phones get day and three-day views |
| Tasks | The to-do list of the week. Drag a task onto a day and hour to schedule it |
| Habits | Daily habits, mood and a weekly summary, private to each person |
| Us | Special dates with a countdown, a shared notebook and scheduled notes |
| Settings | Themes, backgrounds, your own photo, fonts, hour size and motion level |

<img src="docs/phone.jpg" alt="Day view on a phone, with a floating glass tab bar" width="300">

## Features

- **Natural language:** type "Cena el viernes de 8 a 10 pm" and the event is filled in.
- **Repeating events and tasks:** tap the days of the week like in an alarm, forever or between two dates. Each occurrence can be moved, completed or deleted on its own.
- **Reminders:** events, tasks and special dates notify you even when the app is closed, on Windows and Android.
- **Shared calendar:** one person invites the other with a single-use code that expires in 7 days.
- **Scheduled notes:** write a note today, and the other person cannot see it until the day you choose.
- **Shared notebook:** if both people write at the same time, the text from both is kept.
- **Works offline:** changes are saved on the device and synced when the connection returns.
- **Personal look:** six color themes, landscapes for day and night, or your own photo.
- **Accessible motion:** full or reduced animations, reduced transparency and keyboard shortcuts.

## Technical highlights

- **Smooth glass:** the blurred background of the large panels is drawn once on a canvas instead of being recalculated on every frame. Together with animations that run on the graphics card, this took the change to week view from 35% dropped frames to 2% on a 144 Hz desktop screen.
- **Privacy in the database:** the app never reads the tables directly. It calls PostgreSQL functions that check who is asking, and row level security is enabled on every table.
- **Conflict handling:** when two devices change the same item, the newest change wins. Notebook text is merged.
- **Light reminders:** the interface works out the next 60 days of reminders and hands them to the system. Android sets one exact alarm at a time. On Windows the window really closes, and only a small process of about 30 MB stays by the clock.
- **Tests on a real database:** the permission and sync tests run the actual migrations on PostgreSQL in memory, with no server needed.

## Tech stack

- **Interface:** React 19, TypeScript, Vite, Zustand, Base UI and Sonner
- **Animations:** CSS and the Web Animations API, without an animation library
- **Apps:** Tauri 2 (Rust) for Windows and Android, with a small Kotlin layer
- **Cloud:** Supabase (PostgreSQL, accounts and live updates)
- **Tests:** Node.js test runner and PGlite

## Project structure

```text
src/                 Interface
  ui/                Screens and components
  lib/               Dates, repetition, drag, motion, text parsing
  store.ts           App state and sync
  backdrop.ts        Draws the landscape and the glass
src-tauri/           Windows and Android apps
supabase/            Database migrations, email templates and settings
scripts/             Demo mode, landscapes, signing and builds
test/                Permission, sync and logic tests
```

## Run it locally

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
npm run demo
```

Open `http://localhost:4871`. Demo mode uses invented data and a local copy of the cloud, so no account is needed. The demo users are in `scripts/demo-users.json`.

```bash
npm test
```

### Use your own cloud

1. Create a Supabase project and apply `supabase/migrations/`.
2. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (the publishable key).
3. Put the sender's address in `supabase/config.toml`, then run `npm run dev`.

### Build the apps

These commands were made for Windows. They need Rust and the [Tauri requirements](https://tauri.app/start/prerequisites/). Android also needs the Android SDK and NDK.

```bash
npm run desktop:build    # Windows installer
npm run android:llave    # Creates your signing key, only once
npm run android:build    # Signed APK
```

## Credits

- Landscapes: generated with the scripts in `scripts/fondos/`
- Fonts: Nunito, Quicksand and Lora, through Fontsource
