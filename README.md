# 🩺 HealBuddy — Your Personal Health Information Companion

**HealBuddy** is a health-information and wellness companion designed to help people organize everyday health information, keep track of medications, understand their health history, and prepare for more informed conversations with healthcare professionals.

Built with React, Vite, and Supabase, HealBuddy brings health-related tools together in a calm, accessible interface.

> **Medical disclaimer:** HealBuddy is an informational support tool. It does not diagnose, treat, cure, or prevent medical conditions and is not a substitute for professional medical advice, diagnosis, or treatment. Always consult a qualified healthcare professional about medical concerns.

---

## 📑 Table of Contents

- [About the Project](#-about-the-project)
- [Key Features](#-key-features)
- [Technology Stack](#️-technology-stack)
- [Application Architecture](#️-application-architecture)
- [Getting Started](#-getting-started)
- [Environment Configuration](#-environment-configuration)
- [Supabase Backend](#-supabase-backend)
- [Medication Reminders](#-medication-reminders)
- [Running Tests](#-running-tests)
- [Production Build](#-production-build)
- [Docker & Docker Compose](#-docker--docker-compose)
- [Deployment](#-deployment)
- [Security and Privacy](#-security-and-privacy)
- [Medical Safety](#-medical-safety)
- [Known Limitations](#️-known-limitations)
- [Future Improvements](#-future-improvements)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌿 About the Project

Managing everyday health information can be challenging. Medication schedules, symptom notes, previous health information, medical reports, and questions for doctors can become scattered across different places.

HealBuddy aims to make these activities easier to organize through a single, approachable application.

The project includes a React-based user interface and a Supabase-backed architecture for authentication, data access, and selected backend functions. Its feature set includes medication management, health history, symptom-related workflows, doctor-summary preparation, report-related workflows, and voice-assistant functionality.

HealBuddy is being developed with three guiding principles:

- **Clarity:** Make health-related information easier to navigate.
- **Accessibility:** Provide an approachable experience for everyday users.
- **Responsible use:** Support health-information management without replacing professional care.

## ✨ Key Features

### 💊 Medication Management

- Manage medication-related information and schedules.
- Configure scheduled reminders where supported.
- Use browser push notifications when the device, browser, permissions, and subscription are configured correctly.
- Keep reminder processing connected to the backend rather than relying solely on an open application window.

**Important:** Notifications depend on browser and operating-system support, permission settings, network access, and valid push subscriptions. Users should not rely exclusively on HealBuddy for time-critical medication alerts.

### 🩺 Symptom Information and Assessment

- Structured symptom-related interactions.
- Guided questions and symptom-selection workflows.
- Safety-screening logic intended to support responsible handling of health-related inputs.
- Results and informational guidance within the application's supported workflows.

HealBuddy's symptom tools are informational only and must not be interpreted as a definitive diagnosis.

### 📚 Health History

- A dedicated area for health-history information.
- Logic for working with health-related records.
- A centralized interface for reviewing information that users have entered or that the connected backend makes available.

The information displayed depends on the application's current data integrations and account configuration.

### 🧑‍⚕️ Doctor Summary Preparation

- Tools for organizing health-related information.
- Summary-generation logic intended to help users prepare information for discussions with healthcare professionals.

Users should review generated summaries for completeness and accuracy before sharing them with a clinician.

### 📄 Medical Report Workflows

- A dedicated medical-reports interface.
- Report-related processing through the configured backend function.
- A foundation for helping users work with medical-report information.

Availability and accuracy depend on the configured backend, supported inputs, and the current implementation. Extracted or interpreted medical information should always be checked against the original report and, where appropriate, with a healthcare professional.

### 🎙️ Voice Assistant

- A dedicated voice-assistant interface.
- Shared voice-assistant interactions across relevant parts of the application.
- Voice-related guidance and action-handling logic.
- Backend integration for supported assistant workflows.

Voice recognition and speech output can vary by browser, device, language, microphone permissions, and network conditions.

### 👤 Account, Profile, and Demo Access

- Public landing page (`/`) accessible without login.
- Login (`/login`), signup (`/signup`), and onboarding profile setup (`/profile-setup`) pages.
- One-click demo access (**Demo login for the easy access** on `/` and **Try Demo Account** on `/login`) that authenticates via Supabase Auth so judges and reviewers can explore authenticated features without registering.
- A foundation for account-based access to supported health-information features, keeping protected routes behind `AppLayout` session checks.

Account functionality depends on the configured Supabase authentication service and associated database permissions.

### 🔔 Background Reminder Processing

- A Supabase Edge Function for medication-reminder processing.
- Scheduled invocation through Supabase's scheduled-job infrastructure.
- Push delivery through configured Web Push/VAPID credentials.
- Tracking of reminder-dispatch outcomes in the backend.

Successful execution of a scheduled job does not guarantee that every notification will reach or be displayed on every device.

### 📱 Responsive Application Experience

- Component-based React interface.
- Reusable layout and UI components.
- Dedicated pages for major application workflows.
- Web application manifest and service-worker files for supported browser capabilities.

Installability and offline behavior depend on the final deployment configuration and browser support.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React | User interface and component architecture |
| Vite | Development server and production build |
| JavaScript | Application logic |
| CSS | Styling, layouts, and responsive presentation |
| Supabase | Backend services and database integration |
| Supabase Auth | Account authentication, when configured |
| Supabase Edge Functions | Server-side workflows |
| PostgreSQL | Relational data storage through Supabase |
| Web Push / VAPID | Browser push-notification infrastructure |
| Docker & Docker Compose | Optional containerized frontend build and startup |
| Nginx (Alpine) | Production static serving with SPA routing and PWA cache headers |
| Node.js and npm | Development environment and package management |
| Git | Version control |

The exact features available at runtime depend on the deployed frontend, database schema, backend functions, environment variables, and access policies.

---

## 🏗️ Application Architecture

HealBuddy separates the browser-based application from backend services.

```text
User
 │
 ▼
HealBuddy Web Application
 React + Vite
 │
 ├── Authentication and profile
 ├── Medication management
 ├── Symptoms and health history
 ├── Doctor summaries and reports
 └── Voice-assistant interface
 │
 ▼
Supabase Services
 │
 ├── Authentication
 ├── PostgreSQL database
 └── Edge Functions
       ├── send-medication-reminders
       ├── understand-report
       └── voice-assistant
       
Scheduled Job
 │
 ▼
Medication Reminder Function
 │
 ▼
Web Push Service
 │
 ▼
Supported Browser or Device
```

This diagram represents the intended integration structure. Each feature requires its own configuration, access controls, and end-to-end testing.

### Project Structure

```text
HealBuddy/
├── public/
│   ├── favicon.svg
│   ├── manifest.json
│   └── sw.js
├── scratch/
│   └── schema.sql
├── src/
│   ├── components/
│   │   ├── layout/
│   │   ├── symptoms/
│   │   ├── ui/
│   │   └── voice/
│   ├── context/
│   ├── data/
│   ├── lib/
│   ├── pages/
│   ├── styles/
│   ├── App.jsx
│   └── main.jsx
├── supabase/
│   ├── functions/
│   │   ├── send-medication-reminders/
│   │   ├── understand-report/
│   │   └── voice-assistant/
│   └── config.toml
├── test/
├── .dockerignore
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── index.html
├── nginx.conf
├── package.json
├── package-lock.json
├── vercel.json
├── vite.config.js
└── README.md
```

Some local development files, such as `scratch/`, may be excluded from version control. The actual deployment repository should contain only files needed for the application, backend functions, tests, and documented setup.

---

## 🚀 Getting Started

Follow these instructions to run HealBuddy locally.

### Prerequisites

Install the following:

- **Node.js:** Version 18 or newer.
- **npm:** Included with Node.js.
- **Git:** Recommended for version control.
- A Supabase project for backend-connected features.

### 1. Clone the Repository

After the project has been uploaded to GitHub, use its actual repository URL:

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd HealBuddy
```

Replace `YOUR_GITHUB_REPOSITORY_URL` with your repository's clone URL.

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a local `.env.local` file in the project root and configure the required **frontend** variables. See [Environment Configuration](#-environment-configuration).

Never put server-side secrets in frontend environment variables.

### 4. Start the Development Server

```bash
npm run dev
```

Vite will print a local address, usually:

```text
http://localhost:5173
```

Open the displayed address in your browser.

### 5. Stop the Development Server

Press `Ctrl + C` in the terminal.

---

## 🔐 Environment Configuration

Vite exposes variables prefixed with `VITE_` to browser-side code. Treat every `VITE_` value as publicly visible.

Copy `.env.example` to `.env.local` (for local Vite development) or `.env` (for Docker Compose builds) and configure the **frontend** variables:

```dotenv
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
VITE_SUPABASE_ANON_KEY=your_supabase_anon_or_publishable_key
VITE_VAPID_PUBLIC_KEY=your_vapid_public_key
```

`src/lib/supabase.js` reads `VITE_SUPABASE_PUBLISHABLE_KEY` first and falls back to `VITE_SUPABASE_ANON_KEY`.

### Frontend Variables

- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY`: The public publishable or anon key intended for browser clients, subject to proper database Row Level Security (RLS) policies.
- `VITE_VAPID_PUBLIC_KEY`: Public VAPID key used by supported browser push-subscription flows.
- `VITE_DEMO_EMAIL` / `VITE_DEMO_PASSWORD` *(optional)*: Override the default demo account credentials used by the one-click demo login buttons.

### Server-Side Secrets

Backend Edge Functions require server-side secrets such as:

- `SUPABASE_SERVICE_ROLE_KEY`
- `CRON_SECRET`
- `VAPID_PRIVATE_KEY`
- `OPENROUTER_API_KEY`, if used by the configured backend workflow
- `VAPID_SUBJECT`, for Web Push identification

Configure these through your Supabase project's Edge Function secrets. Never put them in `VITE_` variables, pass them into the Docker frontend container, commit them to Git, or include their values in screenshots or public documentation.

### Protect Your Environment Files

Both `.gitignore` and `.dockerignore` exclude local environment files:

```gitignore
.env
.env.*
!.env.example
*.local
```

Only commit `.env.example` with empty values. Never commit `.env`, `.env.local`, service-role keys, private VAPID keys, cron secrets, or third-party API keys.

---

## ☁️ Supabase Backend

HealBuddy uses Supabase for backend-connected functionality.

The project includes the following Edge Function directories:

| Function | Intended role |
|---|---|
| `send-medication-reminders` | Processes eligible medication reminders and dispatches push notifications |
| `understand-report` | Supports the configured report-understanding workflow |
| `voice-assistant` | Supports the configured voice-assistant workflow |

The availability of each function depends on whether it is deployed, its secrets are configured, and its access controls are correct.

### Backend Setup

1. Create or select a Supabase project.
2. Configure the required database tables, indexes, and policies.
3. Configure authentication and account access.
4. Set the necessary Edge Function secrets securely.
5. Deploy the required Edge Functions.
6. Configure any required scheduled jobs.
7. Test each backend workflow with an authorized test account.

For deployment details, consult the [Supabase documentation](https://supabase.com/docs).

### Database Security

Before making HealBuddy available to the public:

- Enable and verify Row Level Security (RLS) on tables containing user-specific information.
- Ensure each user can access only the records they are authorized to access.
- Restrict privileged database functions and administrative keys to server-side use.
- Validate data in backend functions, not only in the browser.
- Review file-storage policies if medical reports or other files are stored.
- Test access controls using multiple test accounts.

A functioning login screen alone does not establish that sensitive health information is protected.

---

## ⏰ Medication Reminders

HealBuddy includes a backend medication-reminder function named `send-medication-reminders`.

The reminder workflow is designed to:

1. Run on a configured schedule.
2. Evaluate eligible, enabled medication schedules.
3. Create or claim reminder-dispatch records as appropriate.
4. Send push notifications to registered browser endpoints.
5. Record delivery attempts and outcomes.
6. Remove invalid push endpoints where supported.

The exact behavior depends on the database schema and function implementation.

### Requirements

- Correct medication schedule and timezone information.
- An enabled scheduled job.
- Properly configured Supabase Edge Function secrets.
- A valid VAPID public/private key pair.
- A browser that supports the required Push API and service-worker features.
- User permission for notifications.
- A valid push subscription for the target device.

### Testing Reminders

Test with a dedicated account and a near-future schedule before relying on reminders.

Check:

- The scheduled job's execution history.
- Edge Function invocation results.
- Reminder-dispatch records.
- Browser notification permission and subscription status.
- Actual delivery with the application open and closed, where supported.

A successful HTTP response means the endpoint handled the request; it does not independently prove that a notification was delivered, displayed, or read.

---

## 🧪 Running Tests

The project contains JavaScript test files covering areas such as health-history logic, doctor-summary logic, medication reminders, push behavior, symptom workflows, and voice-assistant flows.

Run the test command defined by `package.json`. For projects configured with an npm test script, this is usually:

```bash
npm test
```

If no test script exists, inspect the available scripts:

```bash
npm run
```

Run the relevant tests before submitting changes or deploying a new version.

Tests for individual functions are useful, but they do not replace end-to-end testing of authentication, database permissions, notifications, and browser behavior.

---

## 🏗️ Production Build

Create a production build:

```bash
npm run build
```

Vite writes the generated application to:

```text
dist/
```

Preview the production build locally:

```bash
npm run preview
```

Use the address printed by Vite to test the built application.

A successful build confirms that the frontend can be compiled. It does not guarantee that the deployed environment variables, authentication redirects, backend functions, or notification permissions are correct.

---

## 🐳 Docker & Docker Compose

HealBuddy includes a multi-stage `Dockerfile`, `docker-compose.yml`, `.dockerignore`, and `nginx.conf` to containerize and serve the React + Vite frontend with Nginx without modifying the hosted Supabase or Vercel architecture.

### Quick Start (No `.env` Required)

You can start the application immediately without supplying any `.env` file or API keys:

```bash
docker compose up --build
```

Then open:

```text
http://localhost:8080
```

Without a `.env` file, `docker-compose.yml` passes safe placeholder values at build time so the public landing page loads cleanly. Authenticated features require real Supabase credentials.

### Running with Connected Supabase Features

To connect the containerized frontend to your Supabase project:

1. Copy `.env.example` to `.env` and fill in the **frontend** variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`).
2. Build and start the container:

```bash
docker compose up --build
```

Only public `VITE_*` variables are passed as Docker `build.args`. Backend secrets (`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `VAPID_PRIVATE_KEY`, `OPENROUTER_API_KEY`) and `.env*` files are excluded by `.dockerignore` and never enter the image.

### Stopping the Container

```bash
docker compose down
```

### Nginx & PWA Configuration

`nginx.conf` provides:

- **SPA fallback** (`try_files $uri $uri/ /index.html;`) so React Router deep links and refreshes work cleanly.
- **No-cache rules** for `/sw.js`, `/manifest.json`, and `/index.html` so PWA updates and medication reminder push handlers always stay fresh.
- **Long-lived immutable caching** for hashed Vite JS/CSS/image assets and basic security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`).

---

## 🌍 Deployment

HealBuddy can be deployed using a static frontend host that supports Vite applications, together with the configured Supabase backend.

### Frontend Deployment

A typical deployment process is:

1. Push the reviewed application code to a private GitHub repository.
2. Import that repository into a frontend hosting provider.
3. Configure the build command:

   ```bash
   npm run build
   ```

4. Configure the output directory:

   ```text
   dist
   ```

5. Add the required public frontend environment variables in the hosting provider's project settings.
6. Deploy the application.
7. Configure the production URL and authentication redirect URLs where required.
8. Test the live site using a dedicated test account.

### Backend Deployment

Frontend hosting does not automatically deploy Supabase Edge Functions or configure scheduled jobs. Those backend services must be deployed and maintained separately.

### Before Public Release

- Test signup, login, logout, and session handling.
- Verify database access controls with different users.
- Test all backend-connected features.
- Confirm that no server-side secrets are exposed in frontend bundles or Git history.
- Test notification delivery on supported browsers and devices.
- Check mobile layouts, error states, and accessibility.
- Publish a privacy policy and appropriate terms before inviting real users to submit health information.

**Deployment status:** Update this section when the public frontend URL is available and the release checks have been completed.

---

## 🔒 Security and Privacy

HealBuddy may handle sensitive health-related information. Security and privacy must be treated as core product requirements.

Recommended safeguards include:

- Keep service-role keys, API keys, cron secrets, and private VAPID keys on the server.
- Use Row Level Security for user-specific database records.
- Validate and authorize every sensitive backend operation.
- Use HTTPS in production.
- Request only the browser permissions that are necessary.
- Avoid placing medical details in push-notification text, logs, or URLs.
- Minimize stored personal information and define retention and deletion procedures.
- Restrict access to uploaded medical files.
- Rotate credentials promptly if they are accidentally exposed.
- Review third-party services and applicable privacy obligations before a public launch.

This README describes intended safeguards; it is not a security audit or a guarantee of regulatory compliance.

---

## ⚕️ Medical Safety

HealBuddy is intended to support information organization and health-related workflows, not to replace clinical judgment.

- Do not use the application as the sole basis for medical decisions.
- Verify report interpretations and generated summaries against their source material.
- Consult qualified healthcare professionals about symptoms, medication changes, and treatment decisions.
- Do not delay emergency care to use the application.
- Do not rely on browser notifications as the only reminder for essential medication.

For urgent or emergency symptoms, contact local emergency services or seek immediate professional medical care.

---

## ⚠️ Known Limitations

The current implementation and deployment may have limitations, including:

- Browser and device differences in push-notification support.
- Network dependence for backend-connected functionality.
- The need for correct production environment variables and authentication configuration.
- Potential variation in voice-recognition and speech-output support.
- The need to validate report interpretation and generated health summaries.
- A frontend bundle that may benefit from code splitting and performance optimization.
- Features that may require additional testing or configuration before being offered to all users.

Only mark a feature as fully supported after its complete user workflow has been tested in the intended production environment.

---

## 🛣️ Future Improvements

Potential improvements for future releases include:

- [ ] End-to-end testing for major user journeys.
- [ ] More comprehensive accessibility testing.
- [ ] Frontend bundle optimization and lazy loading.
- [ ] Stronger monitoring and diagnostics for scheduled reminders.
- [ ] Improved notification troubleshooting and subscription management.
- [ ] Expanded testing of database access policies.
- [ ] Clearer data export, deletion, and retention workflows.
- [ ] Improved documentation for local development and backend deployment.
- [ ] Additional browser and mobile-device compatibility testing.
- [ ] A documented privacy policy and release-readiness checklist.

These items are a roadmap, not a claim that the features are already implemented.

---

## 🤝 Contributing

Contributions, bug reports, documentation improvements, and testing feedback are welcome.

### Suggested Workflow

1. Create a fork or development branch.
2. Make a focused change.
3. Run relevant tests.
4. Build the project.
5. Review the change for privacy and security issues.
6. Submit a pull request describing the change and its testing.

Do not include real user health information, credentials, private keys, or production secrets in issues, test fixtures, screenshots, or pull requests.

---

## 📜 License

Choose and add a license before distributing the project. Until a license is included in the repository, do not assume that the project is released under the MIT License or another open-source license.

---

## 📬 Contact and Support

For bug reports or feature requests, use the project's GitHub Issues page once the repository is available.

For security concerns, avoid publishing sensitive information or exploitable details in a public issue. Use an appropriate private reporting channel.

---

**HealBuddy — making everyday health information easier to organize, understand, and discuss with healthcare professionals.**
