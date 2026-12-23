# Orion CRM

[![CI/CD](https://github.com/MarouaneDmy/Orion-CRM/actions/workflows/ci.yml/badge.svg)](https://github.com/MarouaneDmy/Orion-CRM/actions/workflows/ci.yml)

A simplified Customer Relationship Management (CRM) application built with the MERN stack (modernized with TypeScript, Vite, and Prisma).

## Architecture

This project follows a monorepo structure with separate frontend and backend applications:

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS
- **Backend**: Node.js 22 + Express 5 + TypeScript + Prisma

## Prerequisites

- **Node.js** >= 22.0.0
- **npm** >= 10.0.0

## Installation

### 1. Clone the repository

```bash
git clone <repository-url>
cd p7-dfsjs
```

### 2. Install backend dependencies

```bash
cd server
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` if needed (default values should work for local development).

### 4. Initialize the database

```bash
npx prisma generate
npx prisma migrate dev --name init
```

### 5. Install frontend dependencies

```bash
cd ../client
npm install
```

### 6. Configure frontend environment

```bash
cp .env.example .env
```

## Running the Application

### Start the backend server

```bash
cd server
npm run dev
```

The API will be available at `http://localhost:8080`

### Start the frontend application

In a new terminal:

```bash
cd client
npm run dev
```

The application will be available at `http://localhost:4200`

## Available Scripts

### Backend (server/)

- `npm run dev` - Start development server with hot reload
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm test` - Run tests in watch mode
- `npm run test:ci` - Run tests once with coverage
- `npm run lint` - Lint code
- `npm run prisma:generate` - Generate Prisma client
- `npm run prisma:migrate` - Run database migrations
- `npm run prisma:studio` - Open Prisma Studio (database GUI)

### Frontend (client/)

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm test` - Run tests in watch mode
- `npm run test:ci` - Run tests once with coverage
- `npm run lint` - Lint code

## Tests

Both applications are tested with Vitest. Tests never need a database or a running API: external dependencies are mocked.

| Part | Location | What is tested |
|---|---|---|
| Back-end | `server/src/**/*.test.ts` | Zod schemas, services, repositories (mocked Prisma client), every API route over HTTP (status codes 200, 201, 204, 400, 404, 500), security headers, CORS, logging |
| Front-end | `client/src/tests/unit/` | API services (mocked axios), lists, forms (create, edit, errors, cancel), dashboard, layout and navigation, with Testing Library |

Coverage reports are written to `coverage/` (open `coverage/index.html`). A minimum threshold of 90 % (lines, statements, functions, branches) is enforced in `vitest.config.ts`: `npm run test:ci` and the CI fail below it.

## Run with Docker

Requirements: Docker Desktop (or Docker Engine 24+ with Compose v2).

```bash
cp .env.example .env          # optional, sets IMAGE_TAG
docker compose up --build     # or docker-compose up --build
```

- Application: http://localhost:4200
- API health check: http://localhost:4200/api/health

| Service | Image | Role |
|---|---|---|
| `backend` | `node:22.23-alpine`, multi-stage | Express API, applies Prisma migrations on startup, SQLite stored in the `crm-data` volume |
| `frontend` | build with `node:22.23-alpine`, served by `nginx:1.30-alpine-slim` | Static React files, proxies `/api` to the backend |

Both containers run as non-root users and expose a Docker healthcheck. The frontend only starts once the backend is healthy.

Useful commands:

```bash
docker compose ps                 # status and health of the containers
docker compose logs -f backend    # follow backend logs
docker compose down               # stop (data is kept in the volume)
docker compose down -v            # stop and delete the database volume
```

## Monitoring with ELK (local)

Logs of the backend (Winston, JSON) and of the frontend (Nginx access logs, JSON) are centralized in a local ELK stack (Elasticsearch, Logstash, Kibana 8.19). The stack is **not** part of the CI/CD pipeline.

Requirements: about 4 GB of free RAM for Docker.

```bash
# 1. Start ELK and wait until the containers are healthy (1 to 2 minutes)
docker compose -f docker-compose-elk.yml up -d
docker compose -f docker-compose-elk.yml ps

# 2. Start the application with its logs sent to Logstash (GELF driver)
docker compose -f docker-compose.yml -f docker-compose.logging.yml up -d --build

# 3. Create the Kibana data view (once)
node monitoring/setup-kibana.mjs

# 4. Generate traffic, errors and an activity peak
node monitoring/generate-traffic.mjs
```

- Kibana: http://localhost:5601 (Discover, Dashboards)
- Elasticsearch: http://localhost:9200
- Index pattern: `orion-crm-logs-*`, one index per day

| File | Role |
|---|---|
| `docker-compose-elk.yml` | Elasticsearch, Logstash and Kibana, with memory limits and healthchecks |
| `docker-compose.logging.yml` | Sends the application containers logs to Logstash (GELF, UDP 12201) |
| `monitoring/logstash/pipeline/logstash.conf` | Parses JSON logs, normalizes fields, writes to Elasticsearch |
| `monitoring/setup-kibana.mjs` | Creates the `Orion CRM logs` data view |
| `monitoring/generate-traffic.mjs` | Generates normal traffic, 400 and 404 errors and a peak of 300 requests |
| `monitoring/dora-metrics.mjs` | Computes DORA metrics and pipeline KPIs from GitHub Actions, SonarQube Cloud and Elasticsearch |
| `monitoring/sonar-report.mjs` | Lists open SonarQube Cloud issues with their rules, Security Hotspots, and the most complex files with their coverage |

Main log fields: `service`, `level`, `event`, `http_method`, `route`, `http_status`, `response_time_ms`.

Compute DORA metrics and KPIs (GitHub public API, SonarQube Cloud public API, local Elasticsearch):

```bash
node monitoring/dora-metrics.mjs
```

Stop everything:

```bash
docker compose -f docker-compose.yml -f docker-compose.logging.yml down
docker compose -f docker-compose-elk.yml down      # add -v to delete the indexed logs
```

## CI/CD pipeline

The whole pipeline is defined in `.github/workflows/ci.yml` and runs on GitHub Actions. The `main` branch is protected: every change goes through a pull request whose checks must pass.

| Trigger | Jobs |
|---|---|
| Push on any branch | Back-end and front-end in parallel (lint, type check, tests with coverage, build), then Docker images build and smoke test with Docker Compose |
| Pull request to `main` | Same jobs, then SonarQube Cloud analysis with Quality Gate |
| Push on `main` (merge of a pull request) | Same jobs and SonarQube Cloud analysis of `main`, then publication of both images to GitHub Container Registry and deployment to the `validation` environment with a smoke test |
| Push of a version tag `vX.Y.Z` | CI jobs, then publication with version tags and deployment |
| Manual (`workflow_dispatch`) | CI jobs (and SonarQube Cloud on `main`), from the Actions tab |

### Continuous deployment

Published images:

- `ghcr.io/marouanedmy/orion-crm-backend`
- `ghcr.io/marouanedmy/orion-crm-frontend`

| Tag | Created | Example |
|---|---|---|
| `sha-<commit>` | every publication, used by the deployment | `sha-3f2a9c1` |
| `latest` | on `main` | `latest` |
| `X.Y.Z`, `X.Y` | on a version tag | `1.0.0`, `1.0` |

Each image comes with an SBOM and a provenance attestation. Deployments are listed in the **Deployments** tab of the repository.

Create a release:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Run a published version locally (`docker login ghcr.io` is required if the packages are private):

```bash
# in .env
IMAGE_TAG=sha-3f2a9c1
docker compose pull
docker compose up -d --no-build
```

Coverage summaries are shown on each run page, and coverage reports and builds are kept as artifacts for 7 days.

### Required repository settings

In **Settings > Secrets and variables > Actions**:

- Secret `SONAR_TOKEN`, the SonarQube Cloud analysis token
- Variable `SONAR_ORGANIZATION`, the SonarQube Cloud organization key
- Variable `SONAR_PROJECT_KEY`, the SonarQube Cloud project key

Automatic Analysis must be disabled in SonarQube Cloud, since the analysis is run by the CI. Image publication uses the automatic `GITHUB_TOKEN`, no extra secret is needed.

### Run the CI checks locally

```bash
cd server && npm ci && npm run prisma:generate && npm run lint && npm run typecheck && npm run test:ci && npm run build
cd ../client && npm ci && npm run lint && npm run typecheck && npm run test:ci && npm run build
```

## Technical choices

| Choice | Why |
|---|---|
| GitHub Actions, one workflow (`ci.yml`) | Native to the repository, no extra service. Jobs depend on each other (`needs`), so an image is never published if a test, the SonarQube Quality Gate or the container smoke test fails |
| GitHub Flow, protected `main` | Small team: short branches merged by pull request, every merge is a release. The ruleset requires the four integration checks to pass |
| Actions pinned by commit SHA, minimal permissions per job | A tag can be moved to malicious code, a SHA cannot. Only the publication job can write packages |
| SonarQube Cloud with `sonar.qualitygate.wait` | Code quality and security are checked on every pull request, and a failed Quality Gate blocks the merge |
| Vitest with mocked database and API, 90 % coverage threshold | Fast and reliable tests (97 in a few seconds) that run anywhere. The CI fails if coverage drops |
| Multi-stage Dockerfiles on official Alpine images, non-root users | Small images without build tools: Docker Scout went from 1 critical and 33 high vulnerabilities on the base image to 0 critical and 1 high on the backend image |
| Nginx instead of `vite preview` for the frontend | `vite preview` is not meant for production. Nginx serves the static files and proxies `/api`, so the browser talks to a single origin and CORS is not needed |
| Prisma migrations applied at container startup | The database schema is always in line with the deployed version, with no manual step |
| GitHub Container Registry, images tagged with the commit SHA | Integrated with the repository, authenticated with the automatic `GITHUB_TOKEN`. The deployment uses exactly the image that was tested, and going back means redeploying a previous tag |
| Local ELK stack fed by the Docker GELF driver | Centralised JSON logs without adding an agent container, kept outside the CI pipeline |
| Dependabot | Weekly pull requests for npm packages, GitHub Actions and Docker images, each one checked by the whole CI |

## Project Structure

```
Orion-CRM/
├── .github/
│   ├── workflows/ci.yml        # CI/CD pipeline (tests, images, SonarQube, publication, deployment)
│   └── dependabot.yml          # Weekly updates of npm packages, GitHub Actions and Docker images
├── client/                     # Frontend React application
│   ├── src/
│   │   ├── components/         # Reusable React components
│   │   ├── pages/              # Page components
│   │   ├── hooks/              # Custom React hooks
│   │   ├── services/           # API client services
│   │   ├── types/              # TypeScript type definitions
│   │   ├── tests/              # Vitest and Testing Library tests, test setup
│   │   ├── App.tsx             # Main App component
│   │   └── main.tsx            # Application entry point
│   ├── Dockerfile              # Multi-stage build, served by Nginx (non-root, port 8080)
│   ├── nginx.conf              # Static files, /api proxy, security headers, JSON logs
│   └── vitest.config.ts        # Test and coverage configuration (90 % threshold)
├── server/                     # Backend Express application
│   ├── src/
│   │   ├── controllers/        # Route handlers (HTTP layer)
│   │   ├── services/           # Business logic layer
│   │   ├── repositories/       # Data access layer
│   │   ├── models/             # Zod validation schemas
│   │   ├── routes/             # API route definitions
│   │   ├── middlewares/        # Request logging
│   │   ├── app.ts              # Express application (testable without listen)
│   │   ├── logger.ts           # Winston JSON logger
│   │   └── index.ts            # Server entry point
│   ├── prisma/                 # Database schema and versioned migrations
│   ├── Dockerfile              # Multi-stage build (non-root, migrations at startup)
│   └── vitest.config.ts        # Test and coverage configuration (90 % threshold)
├── monitoring/                 # Logstash pipeline, Kibana setup, traffic, DORA and SonarQube scripts
├── docker-compose.yml          # Application (backend, frontend, SQLite volume)
├── docker-compose.logging.yml  # Sends container logs to Logstash (GELF)
├── docker-compose-elk.yml      # Local ELK stack (Elasticsearch, Logstash, Kibana)
├── sonar-project.properties    # SonarQube Cloud analysis settings
└── README.md
```

## Features

- **Dashboard**: View statistics and overview
- **Contacts Management**: Create, read, update, and delete contacts
- **Organizations Management**: Manage companies and link them to contacts
- **RESTful API**: Well-structured backend with Controller-Service-Repository pattern
- **Type Safety**: Full TypeScript support on frontend and backend
- **Modern UI**: Tailwind CSS with responsive design

## API Endpoints

### Organizations

- `GET /api/organizations` - Get all organizations
- `GET /api/organizations/:id` - Get organization by ID
- `POST /api/organizations` - Create new organization
- `PUT /api/organizations/:id` - Update organization
- `DELETE /api/organizations/:id` - Delete organization
- `GET /api/organizations/stats` - Get organization statistics

### Contacts

- `GET /api/contacts` - Get all contacts
- `GET /api/contacts/:id` - Get contact by ID
- `POST /api/contacts` - Create new contact
- `PUT /api/contacts/:id` - Update contact
- `DELETE /api/contacts/:id` - Delete contact
- `GET /api/contacts/stats` - Get contact statistics

## Technology Stack

### Frontend

- **React 19**: Modern React with Hooks
- **TypeScript 5.x**: Static typing
- **Vite**: Fast build tool
- **Tailwind CSS**: Utility-first CSS framework
- **TanStack Query**: Data fetching and caching
- **Axios**: HTTP client
- **React Router**: Client-side routing
- **Zustand**: Lightweight state management

### Backend

- **Node.js 22 LTS**: JavaScript runtime
- **Express 5**: Web framework
- **TypeScript 5.x**: Static typing
- **Prisma**: Modern ORM
- **SQLite**: Development database
- **Zod**: Runtime type validation
- **Vitest**: Testing framework

## Development Guidelines

### Code Style

- Use **TypeScript strict mode**
- No `any` types allowed
- Use **functional components** and hooks (no class components)
- Use `async/await` for asynchronous operations (no callbacks)
- Follow the **Controller-Service-Repository** pattern on the backend

### Architecture Principles

- **Separation of Concerns**: Clear separation between UI, business logic, and data access
- **Type Safety**: Define interfaces/types for all data structures
- **Custom Hooks**: Extract complex logic into reusable hooks
- **API Layer**: Centralized API calls in service files
- **Validation**: Use Zod schemas for input validation

## License

MIT
