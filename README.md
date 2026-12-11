# MDMS – Meter Data Management System

## Overview

MDMS is a web-based Meter Data Management System developed using React and TypeScript. It provides separate interfaces for Enterprise Administrators, Zone Administrators, and End Users to manage and monitor meter-related information.

The project uses JSON Server as a demonstration API and generated sample data for development and testing.

## Features

### 1. Enterprise Admin

- Enterprise dashboard with key statistics.
- Zone management.
- Meter management.
- User and role management.
- Reports and analytics.
- Alert monitoring.
- Audit log viewing.
- Enterprise settings.

### 2. Zone Admin

- Zone dashboard with zone-specific statistics.
- Meter management and meter details.
- Customer management.
- Reports and billing analytics.
- Alert monitoring and status updates.
- Zone-level settings, including daily usage alert threshold.

### 3. End User

- Personal dashboard.
- Meter data and consumption information.
- Bill listing and bill details.
- Mock UPI, card and net-banking bill payments with downloadable receipts and payment history.
- Alerts and notifications.
- User settings.

## Technology Stack

| Category          | Technologies              |
| ----------------- | ------------------------- |
| Frontend          | React, TypeScript, Vite   |
| Routing           | React Router              |
| API Requests      | Axios                     |
| Charts            | Recharts                  |
| Demo Backend      | JSON Server               |
| Styling           | CSS                       |
| Development Tools | Node.js, npm, Git, GitHub |

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Installation

Clone the repository:

```bash
git clone https://github.com/Mahesh-010/MDMS
cd MDMS
```

Install dependencies:

```bash
npm install
```

## Generate Sample Data

Generate and validate the sample database:

```bash
npm run seed
```

**Warning:** Running the seed command replaces `db.json` with the generated sample dataset. Back up any data you want to keep before running it.

## Run the Application

Start the JSON Server in the first terminal:

```bash
npm run api
```

The API will be available at:

`http://localhost:3001`

Start the React application in a second terminal:

```bash
npm run dev
```

Open the local URL printed by Vite, normally:

`http://localhost:5173`

## Demo Navigation

Sign in with an account from the generated `users` collection. The account role determines the dashboard; there is no role switcher on the login page. Protected routes remember their requested destination and return users there after login when their role is allowed.

## Email and password recovery

The demo uses a **JSON Server mail-preview fallback**. New Zone Admin accounts, new customer accounts, and password reset links are written to the `mailPreview` collection. Open `/mail-preview` in the running app to inspect the messages. No email is sent. The generated reset token expires after one hour and is cleared after it is used. Running `npm run seed` resets the preview inbox.

The JSON Server fallback is for local demonstrations only. User passwords are stored as salted PBKDF2-SHA-256 hashes, but JSON Server exposes the user records and the browser performs password verification. Reset tokens and mail previews are also stored in plain JSON. This is not production authentication; replace it with a secure backend and real email provider before deployment.

## Mock bill payments

The End-user payment flow is a local demonstration backed by the JSON Server `payments` collection. Successful mock payments update the bill, save a payment record, add a customer notification, and write an audit log. Use only a fake card number beginning with `9999` or a demo UPI ID ending in `@demo`; never enter real payment details. Use `decline@demo`, a `9999` number ending in `0000`, or the demo declining bank option to exercise the failure-and-retry flow. `npm run seed` resets payment history.

## Available Scripts

| Command           | Description                            |
| ----------------- | -------------------------------------- |
| `npm install`     | Install project dependencies           |
| `npm run seed`    | Generate sample database               |
| `npm run api`     | Start JSON Server                      |
| `npm run dev`     | Start Vite development server          |
| `npm run build`   | Type-check and create production build |
| `npm run lint`    | Run ESLint                             |
| `npm run preview` | Preview production build               |

## Project Structure

```text
MDMS/
├── public/
├── scripts/
│   └── generate-data.js
├── src/
│   ├── app/
│   ├── auth/
│   ├── modules/
│   │   ├── enterprise-admin/
│   │   ├── zone-admin/
│   │   └── end-user/
│   ├── services/
│   ├── shared/
│   └── main.tsx
├── db.json
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## JSON Server API Examples

This project uses `json-server@1.0.0-beta.15`.

### Filtering

```text
/meters?zoneId=zone-mangalore&status=active
/bills?status:eq=overdue&amount:gte=500
/users?name:contains=an
```

### Sorting

```text
/bills?_sort=issuedAt
/bills?_sort=-issuedAt,amount
```

### Pagination

```text
/bills?ownerId=customer-001&_sort=-issuedAt&_page=1&_per_page=10
```

Supported condition operators include:

`eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `in`, `contains`, `startsWith`, and `endsWith`.

Pagination uses `_page` and `_per_page`, returning a `data` array with paging metadata.

## Demo Limitations

- Demo user passwords are stored as salted PBKDF2-SHA-256 hashes in JSON Server; the demo password is shared by generated accounts and must not be used outside local development.
- Zone Admin requests are scoped by the signed-in user's zone and guarded by client checks, but JSON Server does not enforce authorization. A user can bypass browser-side restrictions by calling the API directly.
- JSON Server provides the demonstration data API; it is not a production backend.
- Status and settings changes are demonstration operations and may update the local JSON database.
- Sample data is generated for development and testing.

## Validation

Run the following commands before submitting changes:

```bash
npm run build
npm run lint
```

## Future Scope

- Integration with a production backend using ASP.NET Core Web API.
- SQL Server database integration.
- Secure authentication and role-based authorization.
- Real-time meter data collection and monitoring.
- Advanced reporting and analytics.

## Contributors

Developed collaboratively as part of the MDMS project.


## Phase 3 Scripts

- `npm run seed` — Seed `db.json` with initial demo data.
- `npm run api` — Start JSON Server on port `3001`.
- `npm run server` — Start JSON Server (`scripts/start-server.js`).
- `npm run ops` — Start the Express operations server (`server/index.ts`) on port `3002`.
- `npm run simulate` — Run the meter reading simulator and alert engine (`scripts/simulator.ts`).
- `npm run bills -- YYYY-MM` — Generate monthly bills and run overdue checks (`scripts/generate-bills.ts`).
- `npm run retention` — Remove expired readings, notifications, and audit logs (`scripts/retention.ts`).
- `npm run dev:all` — Start the Vite app, JSON Server API, Express ops server, and simulator concurrently.
