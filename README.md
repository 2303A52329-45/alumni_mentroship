# 🎓 AlumniOS — Constraint-Based Micro-Mentorship & Referral Management System

> Alumni time is finite. AlumniOS makes every minute count.

---

## 📐 Architecture Overview

```
alumniOS/
├── backend/
│   ├── config/
│   │   └── db.js              # PostgreSQL pool
│   ├── routes/
│   │   ├── users.js           # CRUD + reputation
│   │   ├── slots.js           # Alumni availability slots
│   │   ├── requests.js        # Student → slot requests + priority engine
│   │   ├── tasks.js           # Action items from accepted requests
│   │   ├── reviews.js         # Mutual reviews + reputation update
│   │   ├── notifications.js   # In-app notifications
│   │   └── dashboard.js       # Stats + leaderboard
│   ├── schema.sql             # Full DB schema with triggers & functions
│   ├── index.js               # Express app entry point
│   ├── package.json
│   └── .env
└── frontend/
    ├── src/
    │   ├── App.jsx            # All pages + components (single-file SPA)
    │   └── main.jsx           # React entry point
    ├── index.html
    ├── vite.config.js
    └── package.json
```

---

## 🗄️ Database Schema

### Tables

| Table           | Purpose                                              |
|-----------------|------------------------------------------------------|
| `users`         | Students, alumni, admins. Holds reputation score.   |
| `alumni_slots`  | Alumni define limited slots by type (resume, mock interview, etc.) |
| `requests`      | Student submits structured request against a slot   |
| `tasks`         | Action items created from accepted requests         |
| `reviews`       | Mutual post-session ratings (1–5 stars)             |
| `notifications` | In-app notification feed per user                   |

### Key DB Features
- **Auto-expire trigger** — `expire_stale_requests()` function; called every hour by Node cron
- **Priority score function** — `compute_priority(student_id, created_at)` combines reputation + request age
- **Auto-updated `updated_at`** — trigger on all mutable tables
- **Slot capacity enforcement** — DB constraint + transaction-level `FOR UPDATE` lock prevents over-booking
- **Reputation recalculation** — rolling average of all review ratings, capped at 0–100

---

## 🚀 Setup Instructions

### 1. PostgreSQL — Initialize the database

```bash
psql -U postgres -c "CREATE DATABASE alumni_mentorship;"
psql -U postgres -d alumni_mentorship -f backend/schema.sql
```

### 2. Backend

```bash
cd backend
npm install
# Rename .env if needed and verify your DB credentials
npm run dev       # uses nodemon for hot reload
# OR
npm start         # production
```

Backend runs at: **http://localhost:3000**

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at: **http://localhost:5173**

The Vite dev server proxies `/api` → `http://localhost:3000`, so no CORS issues.

---

## 🔌 API Reference

### Users  `/api/users`

| Method | Endpoint             | Description                      |
|--------|----------------------|----------------------------------|
| GET    | `/api/users`         | List all users (`?role=student`) |
| GET    | `/api/users/:id`     | Get single user                  |
| POST   | `/api/users`         | Create user                      |
| PATCH  | `/api/users/:id`     | Update user fields               |
| DELETE | `/api/users/:id`     | Delete user                      |
| GET    | `/api/users/:id/reviews` | Reviews received by user    |

**POST `/api/users` body:**
```json
{
  "name": "Ravi Kumar",
  "email": "ravi@example.com",
  "role": "alumni",
  "company": "Google",
  "graduation_year": 2019,
  "bio": "SWE at Google, happy to help!",
  "skills": ["DSA", "System Design", "Python"]
}
```

---

### Alumni Slots  `/api/slots`

| Method | Endpoint              | Description                               |
|--------|-----------------------|-------------------------------------------|
| GET    | `/api/slots`          | All open slots (`?type=resume_review`)    |
| GET    | `/api/slots/:id`      | Single slot detail                        |
| POST   | `/api/slots`          | Create slot (alumni only)                 |
| PATCH  | `/api/slots/:id`      | Update slot / toggle open/closed          |
| DELETE | `/api/slots/:id`      | Delete slot                               |
| GET    | `/api/slots/:id/stats`| Request stats for a slot                  |

**Slot types:** `resume_review` · `mock_interview` · `referral` · `career_advice` · `project_guidance` · `networking`

**POST `/api/slots` body:**
```json
{
  "alumni_id": 2,
  "slot_type": "mock_interview",
  "title": "30-min DSA Mock Interview",
  "description": "LeetCode medium-level problems, feedback included.",
  "max_requests": 5,
  "duration_mins": 30,
  "expires_at": "2026-04-30T00:00:00Z"
}
```

---

### Requests  `/api/requests`

| Method | Endpoint                     | Description                              |
|--------|------------------------------|------------------------------------------|
| GET    | `/api/requests`              | List (`?student_id=` or `?alumni_id=`)   |
| GET    | `/api/requests/:id`          | Single request detail                    |
| POST   | `/api/requests`              | Submit request (student only)            |
| PATCH  | `/api/requests/:id/status`   | Update status (accept/reject/complete)   |
| DELETE | `/api/requests/:id`          | Cancel pending request                   |

**POST `/api/requests` body:**
```json
{
  "student_id": 1,
  "slot_id": 3,
  "subject": "Resume review for SWE internship",
  "message": "Hi! I'm applying to Google this cycle and would love feedback on my resume.",
  "attachments": ["https://drive.google.com/my-resume.pdf"]
}
```

**PATCH status body:**
```json
{ "status": "accepted", "scheduled_at": "2026-03-25T14:00:00Z" }
```
Valid values: `accepted` · `rejected` · `completed` · `cancelled`

---

### Tasks  `/api/tasks`

| Method | Endpoint        | Description                            |
|--------|-----------------|----------------------------------------|
| GET    | `/api/tasks`    | List (`?assigned_to=` / `?request_id=`)|
| POST   | `/api/tasks`    | Create task                            |
| PATCH  | `/api/tasks/:id`| Update status / fields                 |
| DELETE | `/api/tasks/:id`| Delete task                            |

**Task statuses:** `todo` → `in_progress` → `done`

---

### Reviews  `/api/reviews`

| Method | Endpoint      | Description                               |
|--------|---------------|-------------------------------------------|
| GET    | `/api/reviews`| List (`?reviewee_id=` / `?reviewer_id=`)  |
| POST   | `/api/reviews`| Submit review (completed sessions only)   |

**POST `/api/reviews` body:**
```json
{
  "request_id": 4,
  "reviewer_id": 1,
  "reviewee_id": 2,
  "rating": 5,
  "comment": "Amazing mock interview! Clear explanations and detailed feedback."
}
```

---

### Notifications  `/api/notifications`

| Method | Endpoint                          | Description               |
|--------|-----------------------------------|---------------------------|
| GET    | `/api/notifications/:userId`      | Get user's notifications  |
| PATCH  | `/api/notifications/:userId/read-all` | Mark all as read      |
| PATCH  | `/api/notifications/:id/read`     | Mark single as read       |

---

### Dashboard  `/api/dashboard`

| Method | Endpoint                   | Description                    |
|--------|----------------------------|--------------------------------|
| GET    | `/api/dashboard/stats`     | Platform-wide counts & ratings |
| GET    | `/api/dashboard/leaderboard` | Top 10 alumni by reputation  |

---

## 🧠 Core System Logic

### Priority-Based Queue
When a student submits a request:
1. Base priority = student's `reputation_score`
2. Score increases with request age (hourly cron updates via `compute_priority`)
3. Alumni see requests ordered by `priority_score DESC` — higher-reputation, longer-waiting students surface first

### Slot Capacity Enforcement
- Alumni set `max_requests` per slot (default: 3)
- On each `POST /requests`, a `FOR UPDATE` row lock is acquired on the slot
- `current_count` increments atomically; slot auto-closes when `current_count >= max_requests`
- Slot re-opens automatically when a request is rejected or cancelled

### Reputation Model
- **Students:** +1 rep on session completion; rolling average of received ratings
- **Alumni:** Rolling average of all received review ratings × 20 (scaled to 0–100)
- Leaderboard ranks alumni by reputation + completed sessions

### Request Expiry
- Requests auto-expire after 7 days (configurable via `expires_at`)
- Node.js `setInterval` calls `expire_stale_requests()` every hour
- Expired requests free up no slot capacity (they were already counted as active)

---

## 🖥️ Frontend Pages

| Page           | Who Uses It | Features                                                    |
|----------------|-------------|-------------------------------------------------------------|
| Login          | Everyone    | Enter user ID to sign in                                    |
| Dashboard      | Everyone    | Platform stats, top alumni leaderboard                      |
| Users          | Admin       | Create/delete users, filter by role                         |
| Slots          | All         | Browse open slots; alumni create/close; students request    |
| Requests       | All         | Alumni: accept/reject/complete; students: view/cancel       |
| Tasks          | All         | Kanban board: todo → in progress → done                    |
| Notifications  | All         | Realtime feed with unread badge, mark-all-read              |

---

## 📦 Dependencies

### Backend
```
express     ^5   — HTTP server
pg          ^8   — PostgreSQL client
dotenv      ^17  — Environment config
cors        ^2   — Cross-origin headers
nodemon     ^3   — Dev hot reload
```

### Frontend
```
react       ^18  — UI framework
react-dom   ^18  — DOM renderer
vite        ^5   — Build tool + dev server
```

---

## 🔮 Future Enhancements

- JWT authentication (replace user-ID login)
- Email notifications via Nodemailer / SendGrid
- WebSocket for real-time notifications
- File upload for resume attachments (Multer + S3)
- Admin panel with full user management
- Calendar integration for scheduling accepted sessions
- Mobile app (React Native)
