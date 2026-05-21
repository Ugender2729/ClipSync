## ClipSync – Secure Realtime Clipboard for Small Teams

ClipSync is a minimalist, dark-mode-first web app that lets up to **three teammates** share clipboard contents in realtime inside a private room. Built with **React (Vite)**, **Tailwind CSS**, and **Supabase** (Auth, Database, Realtime).

### Tech Stack

- **Frontend**: React 18, Vite, TypeScript
- **Styling**: Tailwind CSS, modern dark UI
- **Backend**: Supabase (Postgres, Auth, RLS, Realtime)

---

## 1. Folder Structure

- **`index.html`** – Vite entry HTML, dark-mode root.
- **`package.json`** – Scripts and dependencies.
- **`vite.config.ts`** – Vite config with React SWC.
- **`tailwind.config.cjs`**, **`postcss.config.cjs`** – Tailwind/PostCSS setup.
- **`tsconfig.json`** – TypeScript config.
- **`.env.example`** – Supabase environment template.
- **`supabase_schema.sql`** – Tables + RLS policies for Supabase.
- **`src/`**
  - **`main.tsx`** – React root, router wiring.
  - **`App.tsx`** – App routes and layout shell.
  - **`index.css`** – Tailwind entry + base styles.
  - **`supabase/`**
    - **`client.ts`** – Supabase client instance.
    - **`SupabaseProvider.tsx`** – Session management + anonymous auth.
  - **`components/`**
    - **`Layout.tsx`** – Shared page chrome.
    - **`RoomForm.tsx`** – Create/join room flow.
    - **`ClipboardBoard.tsx`** – Realtime clipboard stream, auto-copy, copy buttons.
    - **`RoomUsers.tsx`** – Active users list with realtime updates.
  - **`pages/`**
    - **`HomePage.tsx`** – Landing page + room form.
    - **`RoomPage.tsx`** – Room view, invite link, clipboard board, user list.

---

## 2. Supabase SQL Setup

1. In the Supabase dashboard, go to **SQL Editor**.
2. Create a new query and paste the contents of **`supabase_schema.sql`**.
3. Run the script.

This will:

- Create tables:
  - **`rooms`** – Room metadata.
  - **`users`** – Per-room membership, linked to `auth.users`.
  - **`clipboard_messages`** – Clipboard history per room.
- Configure **RLS**:
  - Rooms are only visible to members.
  - Membership is limited to **3 users per room** (`room_has_capacity`).
  - Clipboard messages are only visible within the room and only insertable by members.
- Register the tables in the **`supabase_realtime`** publication.

---

## 3. Database Schema (Overview)

### `rooms`

- `id uuid primary key default gen_random_uuid()`
- `created_at timestamptz default now()`
- `max_members integer default 3`

### `users`

- `id uuid primary key references auth.users(id)`
- `room_id uuid references public.rooms(id)`
- `name text not null`
- `joined_at timestamptz default now()`

### `clipboard_messages`

- `id uuid primary key default gen_random_uuid()`
- `room_id uuid references public.rooms(id)`
- `user_id uuid references auth.users(id)`
- `content text not null`
- `created_at timestamptz default now()`

> **Note**: There is intentionally **no global listing** of rooms; access is always scoped by membership and RLS.

---

## 4. RLS Policies (Summary)

- **Rooms**
  - **Select**: Allowed only if the current user has a membership row in `users` with the same `room_id`.
  - **Insert**: Any authenticated user can create a room.
- **Users**
  - **Select**: Users in the same room can see each other.
  - **Insert**: User can only insert a row where `id = auth.uid()` **and** `room_has_capacity(room_id)` is true (max 3).
  - **Delete**: User can delete their own membership row (leave room).
- **Clipboard Messages**
  - **Select**: Only users in the same room can read messages.
  - **Insert**: Only if `user_id = auth.uid()` and the user is a member of that room.

---

## 5. Local Setup Instructions

### 5.1 Prerequisites

- Node.js 18+ and npm (or pnpm/yarn).
- A Supabase project (free tier is fine).

### 5.2 Configure Environment

1. In your Supabase project, go to **Project Settings → API**.
2. Copy:
   - **Project URL**
   - **anon public key**
3. In this repo, create an `.env` file from the template:

```bash
cp .env.example .env
```

4. Fill in:

```bash
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 5.3 Install Dependencies

```bash
npm install
```

### 5.4 Apply Database Schema + RLS

1. Open **`supabase_schema.sql`**.
2. Paste into the **Supabase SQL Editor**.
3. Execute the query. Confirm that tables `rooms`, `users`, and `clipboard_messages` are created and RLS is enabled.

### 5.5 Enable Anonymous Auth (or Swap Auth Strategy)

This project, by default, signs users in **anonymously** for fast onboarding.

1. In Supabase dashboard, go to **Authentication → Providers**.
2. Ensure that **Anonymous** auth (or the equivalent guest/unauthenticated method) is **enabled** for your project.
3. If anonymous auth is not available in your project/version:
   - Replace logic in `SupabaseProvider.tsx` with your preferred auth flow (e.g., magic links or OAuth).
   - Update RLS policies to still depend on `auth.uid()`.

### 5.6 Run the App Locally

```bash
npm run dev
```

Open the URL printed in the console (usually `http://localhost:5173`).

---

## 6. Application Behavior

- **Create Room**
  - Enters a display name and clicks **Create room**.
  - App:
    - Ensures there is a Supabase `auth` session (anonymous by default).
    - Inserts an empty row into `rooms` (ID auto-generated).
    - Inserts a corresponding row into `users` linking the current user to the room.
    - Navigates to `/room/:roomId`.
- **Join Room**
  - Enters display name and room ID, then clicks **Join room**.
  - App:
    - Validates that the room exists.
    - Attempts to insert a `users` row; RLS + `room_has_capacity` enforce the 3-user cap.
    - Navigates to `/room/:roomId`.
- **Realtime Clipboard**
  - Room page subscribes to `clipboard_messages` filtered by `room_id`.
  - New messages are rendered in the stream instantly.
  - Each message shows **sender name** and **timestamp**, with a **Copy** button.
- **Auto-copy on Receive**
  - User toggles **Auto-copy on receive**.
  - Browser may prompt for clipboard permission.
  - On each new message, `navigator.clipboard.writeText` is called and errors are surfaced via toasts.
  - Some browsers restrict programmatic clipboard writes; this feature is best-effort.
- **Active Users**
  - `RoomUsers` subscribes to `users` table changes for the current `room_id`.
  - Displays up to 3 users with avatar initials and "online" badge.

---

## 7. Deployment Guide

### 7.1 Frontend (Vercel / Netlify / Render)

**Build command**

```bash
npm install
npm run build
```

**Output directory**

- `dist`

**Environment variables**

- Add these in your hosting provider’s dashboard:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`

**Steps (example: Vercel)**

1. Push this repo to GitHub.
2. In Vercel:
   - **New Project → Import from GitHub**.
   - Set **Framework Preset** = Vite.
   - Set environment variables.
   - Deploy.

### 7.2 Backend (Supabase)

Supabase is fully managed:

- Keep **`supabase_schema.sql`** under version control.
- For new environments (e.g., staging), create a new Supabase project and re-apply the SQL.

### 7.3 Security Checklist for Production

- **Auth**
  - Decide whether anonymous auth is acceptable for your team.
  - If not, force **OAuth** or **passwordless** and update the UI to require sign-in.
- **RLS**
  - Confirm RLS is **enabled** on all three tables.
  - Ensure no `authenticated` or `anon` roles have broad `SELECT` on these tables.
- **Keys**
  - Never expose the **service role key** in the frontend.
  - Use only the **anon key** in `.env`/hosting environment.

---

## 8. Extending the MVP

- Add room passwords (store salted hash on `rooms` and wire `RoomForm` to validate).
- Allow renaming and presence timeouts (e.g., last seen).
- Add per-room settings like message retention or pinning.
- Add syntax highlighting for code blocks using a lightweight highlighter.

This repository is designed as a clean, production-ready starting point for your team’s private realtime clipboard. Adapt the auth strategy and UI copy to match your security requirements.

