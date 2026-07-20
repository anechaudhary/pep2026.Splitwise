# SplitWise++

Smart Group Expense & Settlement Management Platform — MERN Stack.

A production-style implementation of a Splitwise-like app: friends, groups, expenses with equal/percentage/custom splits, a debt-simplification balance engine, settlements, notifications, analytics, PDF reports, and an admin panel.

---

## 1. Project Structure

```
SplitWise++/
├── backend/     # Express + MongoDB REST API
└── frontend/    # React 19 + Vite SPA
```

See each folder for its own internal structure — it follows the MVC layout (routes → controllers → models) on the backend and the components/pages/services/features layout on the frontend, exactly as specified in the architecture document.

---

## 2. Prerequisites

- Node.js 18+
- A MongoDB Atlas cluster (free tier is enough) — or local MongoDB
- (Optional) An SMTP-capable email account for password-reset emails, e.g. a Gmail account with an [App Password](https://myaccount.google.com/apppasswords)

---

## 3. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit `.env`:

```
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb+srv://<user>:<password>@cluster0.mongodb.net/SplitWise++
JWT_SECRET=<a long random string>
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
```

Run it:

```bash
npm run dev      # nodemon, auto-restarts on change
# or
npm start        # plain node
```

The API boots on `http://localhost:5000`. Health check: `GET /api/v1/health`.

> If you don't want to configure SMTP right now, everything works except the forgot-password email will fail to send (register/login/all core features are unaffected).

---

## 4. Frontend Setup

```bash
cd frontend
npm install
cp .env.example .env
```

`.env`:
```
VITE_API_URL=http://localhost:5000/api/v1
```

Run it:

```bash
npm run dev
```

Opens on `http://localhost:5173`. Vite is also configured to proxy `/api` and `/uploads` to `http://localhost:5000` during dev, so you can leave `VITE_API_URL` unset and it still works locally.

---

## 5. Development Workflow

1. Start MongoDB Atlas (or local Mongo) and confirm your connection string.
2. `cd backend && npm run dev` — leave running in one terminal.
3. `cd frontend && npm run dev` — leave running in another terminal.
4. Visit `http://localhost:5173`, register an account, and go.
5. To create an **admin** user for testing the Admin panel: register normally, then manually set `role: "admin"` on that user document in MongoDB Atlas (Collections → users → edit document). There's no public "become admin" endpoint by design.

---

## 6. What's Implemented

**Backend (fully working):**
- Auth: register, login, logout, get current user, change password, forgot/reset password (JWT + bcrypt)
- Users: profile update, avatar update, user search (by email/username/phone)
- Friends: send/accept/reject/cancel requests, remove friend, friend list
- Groups: create/edit/delete (soft delete), add/remove members, leave group
- Expenses: create/edit/delete, equal/percentage/custom splits computed server-side, search & filter, bill image upload
- **Balance engine**: net balances per group + greedy debt-simplification (minimum number of settling transactions)
- Settlements: record a payment, settlement history, mark completed
- Notifications: generated automatically on friend requests, group invites, expenses, and settlements
- Analytics: summary cards, monthly trend, category breakdown, recent activity
- Reports: monthly report data + PDF export (pdfkit)
- Admin: platform stats, user/group/expense listings, activate/deactivate users
- Security: Helmet, CORS, rate limiting (general + strict on auth), centralized error handling, input validation

**Frontend (fully working, wired to the live API):**
- All 17 pages from the plan, connected with React Query + Axios
- Auth flows with protected routes and an admin-only route guard
- Group creation with friend picker, expense creation with a live split-type UI
- Group detail tabs: expenses / balances (with "Settle" action) / settlement history / members
- Analytics charts (Recharts: pie, bar, line)
- Notifications with read/unread state
- Admin dashboard with tabbed tables
- Design system: Inter font, indigo/slate palette, no gradients/emoji — Linear/Stripe-style

---

## 7. Deployment

### Backend → Render
1. Push `backend/` to a GitHub repo (or the repo root, pointing Render at the `backend` subdirectory).
2. New → Web Service → connect the repo.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add all `.env` variables in Render's Environment tab (use your real MongoDB Atlas URI and a strong `JWT_SECRET`; set `CLIENT_URL` to your deployed Vercel URL).

### Frontend → Vercel
1. Push `frontend/` to GitHub.
2. Import the project in Vercel, framework preset: Vite.
3. Build command: `npm run build`, output directory: `dist`.
4. Add environment variable `VITE_API_URL` = `https://<your-render-service>.onrender.com/api/v1`.

### Database → MongoDB Atlas
1. Create a free M0 cluster.
2. Database Access → add a user with a strong password.
3. Network Access → allow access from anywhere (`0.0.0.0/0`) for simplicity, or Render's static IPs if you set that up.
4. Copy the connection string into both your local `.env` and Render's environment variables.

No Docker, no separate build step beyond the two commands above — matches the "keep it simple" requirement for the project.

---

## 8. API Reference (summary)

Base URL: `/api/v1`. Full endpoint list is in the architecture planning document delivered earlier in this project. Every response follows:

```json
// success
{ "success": true, "message": "...", "data": {} }
// error
{ "success": false, "message": "...", "errors": [] }
```

---

## 9. Notes for Viva / Explanation

- **Balance engine** (`backend/utils/balanceCalculator.js`) is a pure function — no DB calls — so it's easy to trace by hand: it nets out `paidBy` credits against `splits[]` debits, subtracts completed settlements, then runs a greedy min-cash-flow pass to minimize the number of "who pays whom" transactions.
- **Splits are always computed server-side** (`buildSplits` in `expense.controller.js`) so the client can never submit tampered totals.
- **Soft deletes** on groups (`isActive: false`) preserve expense history instead of cascading deletes — a deliberate data-integrity choice worth mentioning in viva.
- **Standardized response envelope** and **centralized error middleware** mean every controller can just `throw new Error(...)` with a `statusCode` and the formatting is handled in one place.
