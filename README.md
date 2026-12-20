# InternTrack — Enterprise Internship Management Portal

InternTrack is a full-stack Internship Management Portal built with **Node.js, Express.js, MongoDB Atlas, Mongoose, EJS, and Bootstrap 5** using a modular **MVC + Service Layer** architecture.

---

## 1. Technology Stack

- **Runtime & Framework:** Node.js (v20+), Express.js 4
- **Database & Sessions:** MongoDB Atlas / Mongoose 8, `express-session`, `connect-mongo`
- **Templating & UI:** EJS, Bootstrap 5.3, Bootstrap Icons, Chart.js 4, vanilla JavaScript
- **Security:** `bcrypt`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `express-validator`, custom CSRF synchronizer tokens, NoSQL operator sanitization
- **Files & PDFs:** `multer` (private disk storage with MIME, extension, and magic-byte validation), `pdfkit`
- **Testing:** Jest, Supertest, `mongodb-memory-server`

---

## 2. Prerequisites

- Node.js `v18+` (tested on `v20.19.5`)
- npm `v9+`
- A MongoDB Atlas cluster or local MongoDB instance (`mongod`)

---

## 3. Installation & Environment Configuration

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env` and configure all required variables:
   - `NODE_ENV` (`development` | `production` | `test`)
   - `PORT` (default `3000`)
   - `APP_NAME` (`InternTrack`)
   - `APP_URL` (public base URL, e.g. `https://portal.example.com`)
   - `MONGODB_URI` (MongoDB Atlas connection string)
   - `SESSION_SECRET` (random string >= 32 chars in production)
   - `SESSION_NAME` (default `interntrack.sid`)
   - `SESSION_MAX_AGE_MS` (default `86400000`)
   - `JWT_ACCESS_SECRET` (random string >= 32 chars in production)
   - `JWT_REFRESH_SECRET` (random string >= 32 chars in production)
   - `JWT_ACCESS_EXPIRES_IN` (default `15m`)
   - `JWT_REFRESH_EXPIRES_IN` (default `7d`)
   - `BCRYPT_SALT_ROUNDS` (default `12`)
   - `CORS_ORIGIN` (comma-separated allowed origins)
   - `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`
   - `PASSWORD_RESET_EXPIRES_MINUTES` (default `15`)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` (optional; Nodemailer-ready)

---

## 4. Running the Application & Tests

- **Development:**
  ```powershell
  npm run dev
  ```
- **Production:**
  ```powershell
  $env:NODE_ENV="production"
  npm start
  ```
- **Create First Admin Account (CLI-only, never exposed via HTTP):**
  1. Register a normal account at `/register` using your email address.
  2. Set `ADMIN_EMAIL` and run the promotion CLI in Windows PowerShell:
     ```powershell
     $env:ADMIN_EMAIL="your-email@example.com"
     npm run make-admin
     ```
  3. Sign in at `/login` to be redirected to `/dashboard/admin` (or `/admin/dashboard`).
- **Automated Test Suite:**
  ```powershell
  npm test
  ```

---

## 5. Project Folder Structure

```text
d:\intertrack
├── app.js                     # Express app, Helmet CSP, CORS, rate limits, sanitization
├── server.js                  # Env validation, storage init, DB connect, HTTP + scheduler startup
├── config/                    # constants.js, cors.js, db.js, env.js, session.js
├── controllers/               # Browser & REST API controllers
├── middleware/                # Auth, CSRF, flash, Multer uploads, rate limits, sanitization, errors
├── models/                    # 11 Mongoose schemas (User, Internship, Application, Enrollment, Task, Submission, Evaluation, Notification, Certificate, RefreshToken, PasswordResetToken)
├── public/                    # Static CSS & client-side JS
├── private_uploads/           # Non-public resumes, task attachments, submissions, certificates
├── routes/                    # Browser & API route modules
├── services/                  # Business logic & MongoDB operations
├── tests/                     # 16 Jest integration test suites
├── uploads/                   # Publicly served user profile images
├── utils/                     # AppError, asyncHandler, crypto, logger
├── validators/                # express-validator schemas
└── views/                     # EJS templates & reusable partials
```

---

## 6. User Roles

- **ADMIN:** Full platform governance — user management, internship lifecycle, application review, mentor assignment, task management, submission evaluation, certificate issuance/revocation, and system settings.
- **MENTOR:** Assigned intern visibility, task creation/management within authorized scope, submission review, and performance evaluation.
- **INTERN:** Internship discovery, application submission & withdrawal, task completion & resubmission, evaluation feedback, notifications, and certificate downloads.

---

## 7. Key Browser Routes

- **Auth & Profile:** `/register`, `/login`, `/logout`, `/forgot-password`, `/reset-password/:token`, `/profile`, `/profile/edit`, `/profile/change-password`
- **Dashboards:** `/admin/dashboard`, `/intern/dashboard`, `/mentor/dashboard`, `/settings`
- **Admin Users:** `/admin/users`, `/admin/users/:id`, `/admin/users/:id/status`, `/admin/users/:id/role`
- **Internships & Applications:** `/internships`, `/internships/:slug`, `/internships/:id/apply`, `/intern/applications`, `/intern/applications/:id`, `/admin/internships`, `/admin/applications`, `/applications/:id/resume`
- **Tasks, Reviews & Evaluations:** `/tasks`, `/intern/tasks`, `/intern/submissions`, `/intern/evaluations`, `/reviews`, `/reviews/submissions/:id`, `/tasks/:id/attachments/:fileId`, `/submissions/:id/files/:fileId`
- **Notifications & Certificates:** `/notifications`, `/admin/certificates`, `/intern/certificates`, `/certificates/:id/download`, `/certificates/verify/:certificateId?`

---

## 8. REST API Overview

All protected API routes require `Authorization: Bearer <accessToken>`.

| Group | Method & Endpoint | Auth / Roles | Description |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | Server & MongoDB connection health |
| **Auth** | `POST /api/auth/register` | Public | Register `INTERN` account |
| | `POST /api/auth/login` | Public | Issue JWT access token + `HttpOnly` refresh cookie |
| | `POST /api/auth/refresh` | Refresh Cookie | Rotate refresh token with reuse detection |
| | `POST /api/auth/logout` | Refresh Cookie | Revoke refresh token |
| | `GET /api/auth/me` | JWT | Current authenticated user |
| **Internships** | `GET /api/internships` | Public / JWT | List published internships (or all with `?scope=admin` for `ADMIN`) |
| | `GET /api/internships/:id` | Public / JWT | Get internship by ID or slug |
| | `POST /api/internships` | `ADMIN` | Create draft internship |
| | `PATCH /api/internships/:id` | `ADMIN` | Update internship |
| | `DELETE /api/internships/:id` | `ADMIN` | Delete draft internship |
| **Applications** | `POST /api/internships/:id/apply` | `INTERN` | Submit application with resume |
| | `GET /api/applications/my` | `INTERN` | List own applications |
| | `GET /api/applications/:id` | Owner / `ADMIN` / Assigned `MENTOR` | View application details |
| | `GET /api/admin/applications` | `ADMIN` | List/filter all applications |
| | `PATCH /api/admin/applications/:id/status` | `ADMIN` | Transition application status & enroll on accept |
| | `PATCH /api/admin/applications/:id/assign-mentor` | `ADMIN` | Assign active `MENTOR` to accepted application |
| **Tasks** | `GET /api/tasks` | JWT | Role-scoped task listing |
| | `GET /api/tasks/:id` | JWT | Role-scoped task details |
| | `POST /api/tasks` | `ADMIN`, `MENTOR` | Create & assign task |
| | `PATCH /api/tasks/:id` | `ADMIN`, `MENTOR` | Update task |
| | `DELETE /api/tasks/:id` | `ADMIN`, `MENTOR` | Delete task without submissions |
| | `POST /api/tasks/:id/assign` | `ADMIN`, `MENTOR` | Assign enrolled interns |
| | `GET /api/tasks/:id/attachments/:fileId` | JWT (Authorized) | Download private task attachment |
| **Submissions** | `POST /api/tasks/:id/submit` | `INTERN` | Submit work & files |
| | `GET /api/submissions/my` | `INTERN` | List own submissions |
| | `GET /api/submissions/:id` | Owner / `ADMIN` / Assigned `MENTOR` | View submission & evaluation |
| | `PATCH /api/submissions/:id` | `INTERN` | Resubmit updated work |
| | `GET /api/submissions/:id/files/:fileId` | Authorized | Download private submission file |
| **Reviews** | `GET /api/reviews/pending` | `ADMIN`, `MENTOR` | List pending submissions |
| | `PATCH /api/submissions/:id/review` | `ADMIN`, `MENTOR` | Approve, reject, or request resubmission |
| | `POST /api/submissions/:id/evaluate` | `ADMIN`, `MENTOR` | Create/revise evaluation score & feedback |
| | `GET /api/evaluations/my` | `INTERN` | List own evaluations |
| **Notifications** | `GET /api/notifications` | JWT | List user notifications & unread count |
| | `PATCH /api/notifications/:id/read` | JWT (Recipient) | Mark notification read |
| | `PATCH /api/notifications/read-all` | JWT | Mark all notifications read |
| **Certificates** | `GET /api/certificates/verify/:certificateId` | Public | Verify certificate validity (non-sensitive fields) |
| | `GET /api/certificates/my` | `INTERN` | List own certificates |
| | `GET /api/certificates/:id` | Owner / `ADMIN` | View certificate metadata |
| | `GET /api/certificates/:id/download` | Owner / `ADMIN` | Download generated PDF certificate |
| | `POST /api/admin/certificates/:id/revoke` | `ADMIN` | Revoke certificate |

---

## 9. File Storage & Notification Scheduler

- **Private File Storage:** Resumes (`private_uploads/resumes/`), task attachments (`private_uploads/tasks/`), submission files (`private_uploads/submissions/`), and PDF certificates (`private_uploads/certificates/`) are stored outside `public/` and `uploads/`, and served only via authenticated, role- and ownership-checked download routes.
- **Deployment Note on Ephemeral Filesystems:** Cloud platforms with ephemeral disks (e.g., Heroku, Render free tier, serverless containers) do not persist local `uploads/` or `private_uploads/` across restarts. Mount a persistent volume or swap storage to S3/GCS before production deployment on such hosts.
- **Deadline Reminder Scheduler:** Started once in `server.js` (`startReminderScheduler()`). Uses atomic `findOneAndUpdate` on `InternshipTask.reminderSentWindows` plus `Notification.reminderKey` deduplication so multi-instance deployments do not send duplicate deadline reminders.

---

## 10. Known Limitations

- **Email Delivery:** `emailService.js` is Nodemailer-ready and logs reset links in non-production when SMTP credentials are absent; wire a live Nodemailer transporter in `emailService.js` before enabling production email delivery.
- **Local Disk Uploads:** Local filesystem storage is used for uploaded files and generated PDFs (see persistent storage note above).
