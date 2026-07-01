# Government Grants Monitoring, Transparency & Community Development System

> **Production-ready NestJS backend** for managing government grants, community groups, financial accountability, project monitoring, and fraud detection.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Tech Stack](#tech-stack)
3. [System Roles & RBAC](#system-roles--rbac)
4. [Project Structure](#project-structure)
5. [Quick Start (Docker)](#quick-start-docker)
6. [Manual Setup](#manual-setup)
7. [API Modules](#api-modules)
8. [Withdrawal Approval Flow](#withdrawal-approval-flow)
9. [Environment Variables](#environment-variables)
10. [Database Schema](#database-schema)
11. [Deployment Guide](#deployment-guide)
12. [Default Credentials](#default-credentials)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    NestJS Application (v10)                      │
│                                                                   │
│  ┌─────────┐ ┌──────────┐ ┌───────────┐ ┌──────────────────┐  │
│  │  Auth   │ │  Groups  │ │  Grants   │ │   Withdrawals    │  │
│  │  + JWT  │ │ + RBAC   │ │ Lifecycle │ │  Approval Engine │  │
│  └─────────┘ └──────────┘ └───────────┘ └──────────────────┘  │
│                                                                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐  │
│  │ Finance  │ │Projects  │ │Analytics │ │  Fraud Detection │  │
│  │  Ledger  │ │Milestones│ │Dashboards│ │  Risk Scoring    │  │
│  └──────────┘ └──────────┘ └──────────┘ └──────────────────┘  │
│                                                                   │
│  ┌──────────────┐ ┌──────────────┐ ┌───────────────────────┐  │
│  │ Notifications│ │  Audit Logs  │ │   WebSocket Gateway   │  │
│  │ Email/SMS    │ │  (Immutable) │ │   Real-time Updates   │  │
│  └──────────────┘ └──────────────┘ └───────────────────────┘  │
│                                                                   │
│              Prisma ORM ──────► PostgreSQL                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | NestJS 10 (TypeScript) |
| Database | PostgreSQL 16 |
| ORM | Prisma 5 |
| Auth | JWT + Refresh Tokens + 2FA (TOTP) |
| Real-time | Socket.IO (WebSocket) |
| Email | Nodemailer (SMTP) |
| SMS | Twilio |
| Scheduling | @nestjs/schedule (Cron jobs) |
| Events | @nestjs/event-emitter |
| Docs | Swagger / OpenAPI |
| Logging | Winston |
| Security | Helmet, CORS, Throttler, bcrypt |
| Container | Docker + Docker Compose |

---

## System Roles & RBAC

| Role | Permissions |
|------|-------------|
| `SUPER_ADMIN` | Full system access |
| `GOVERNMENT_ADMIN` | Manage users, groups, grants, categories |
| `MINISTRY_OFFICER` | Create/manage grants, review applications |
| `DISTRICT_OFFICER` | Verify groups, monitor district projects |
| `AUDITOR` | Read-only access to all data + audit logs |
| `FINANCIAL_OFFICER` | Manage wallets, disburse funds, reconcile |
| `GROUP_LEADER` | Manage group, apply for grants, request withdrawals |
| `GROUP_MEMBER` | View group data, approve/reject withdrawals |

---

## Project Structure

```
gov-grants-system/
├── src/
│   ├── main.ts                     # App bootstrap
│   ├── app.module.ts               # Root module
│   ├── auth/                       # JWT auth, 2FA, refresh tokens
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── auth.module.ts
│   │   ├── dto/                    # Login, Register, ChangePassword DTOs
│   │   ├── guards/                 # JWT, Local, Roles guards
│   │   └── strategies/             # Passport JWT/Local strategies
│   ├── users/                      # User management + blacklisting
│   ├── categories/                 # Dynamic category system
│   ├── groups/                     # Group management + members
│   ├── grants/                     # Grant programs lifecycle
│   ├── applications/               # Grant applications + reviews
│   ├── projects/                   # Project monitoring + milestones
│   ├── withdrawals/                # Secure withdrawal approval engine
│   ├── finance/                    # Wallets, transactions, PRN, reconciliation
│   ├── notifications/              # Email/SMS/WebSocket notifications
│   ├── analytics/                  # Dashboards, rankings, reports
│   ├── audit/                      # Immutable audit trail
│   ├── fraud/                      # Fraud detection and risk scoring
│   └── common/
│       ├── prisma/                 # PrismaService (global)
│       ├── decorators/             # @CurrentUser, @Roles, @Public
│       ├── filters/                # HttpExceptionFilter
│       ├── interceptors/           # Transform, Logging
│       ├── utils/                  # WinstonLogger
│       ├── health/                 # Health check endpoints
│       ├── config/                 # Env validation
│       └── dto/                    # PaginationDto
├── prisma/
│   ├── schema.prisma               # Full database schema
│   └── seed.ts                     # Seed data with all roles
├── docker/
│   └── init.sql
├── docker-compose.yml
├── Dockerfile
├── .env.example
├── package.json
├── tsconfig.json
├── nest-cli.json
└── README.md
```

---

## Quick Start (Docker)

### Prerequisites
- Docker Desktop installed
- Docker Compose v2+

```bash
# 1. Clone / extract the project
cd gov-grants-system

# 2. Copy and configure environment
cp .env.example .env
# Edit .env with your values (see Environment Variables section)

# 3. Start all services
docker-compose up -d

# 4. Run database migrations
docker-compose exec app npx prisma migrate deploy

# 5. Seed initial data
docker-compose exec app npx ts-node prisma/seed.ts

# 6. Open Swagger docs
open http://localhost:3000/api/docs
```

### With pgAdmin (dev mode)
```bash
docker-compose --profile dev up -d
# pgAdmin available at http://localhost:5050
# Email: admin@grants.gov.ug | Password: Admin@12345
```

---

## Manual Setup

### Prerequisites
- Node.js 20+
- PostgreSQL 16
- npm or yarn

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit DATABASE_URL and other required values

# 3. Generate Prisma client
npx prisma generate

# 4. Run migrations
npx prisma migrate dev --name init

# 5. Seed database
npm run seed

# 6. Start development server
npm run start:dev

# 7. Build for production
npm run build
npm run start:prod
```

---

## API Modules

All endpoints are prefixed with `/api/v1/` and documented at `/api/docs`.

### Authentication — `/api/v1/auth`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/register` | Register new user |
| POST | `/login` | Login (email + password) |
| POST | `/refresh` | Refresh access token |
| POST | `/logout` | Logout + revoke refresh token |
| POST | `/2fa/verify` | Verify 2FA OTP |
| GET | `/2fa/setup` | Get 2FA QR code |
| POST | `/2fa/enable` | Enable 2FA |
| POST | `/forgot-password` | Request password reset |
| POST | `/change-password` | Change password |
| GET | `/me` | Get current user |

### Categories — `/api/v1/categories`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/` | Create category (dynamic) |
| GET | `/` | List all categories |
| GET | `/flat` | Flat list for dropdowns |
| GET | `/:id` | Category details |
| PUT | `/:id` | Update category |
| PATCH | `/:id/toggle-status` | Activate/deactivate |
| DELETE | `/:id` | Soft-delete |

### Groups — `/api/v1/groups`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/` | Create group |
| GET | `/` | List groups (filter by district/category/status) |
| GET | `/:id` | Group details with members |
| PUT | `/:id` | Update group |
| PATCH | `/:id/verify` | Verify group |
| POST | `/:id/members` | Add member |
| DELETE | `/:id/members/:userId` | Remove member |
| PATCH | `/:id/suspend` | Suspend group |
| PATCH | `/:id/blacklist` | Blacklist group |
| GET | `/:id/performance` | Performance scores |

### Grants — `/api/v1/grants`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/` | Create grant program |
| GET | `/` | List grants |
| GET | `/:id` | Grant details |
| GET | `/:id/stats` | Budget/application stats |
| PUT | `/:id` | Update grant |
| PATCH | `/:id/publish` | Publish (open for applications) |
| PATCH | `/:id/close` | Close grant |

### Applications — `/api/v1/applications`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/` | Create application |
| GET | `/` | List applications |
| GET | `/:id` | Application details |
| PATCH | `/:id/submit` | Submit for review |
| POST | `/:id/review` | Score and review |
| PATCH | `/:id/approve` | Approve (creates wallet + project) |
| PATCH | `/:id/reject` | Reject with reason |

### Withdrawals — `/api/v1/withdrawals` ⭐
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/` | Create withdrawal request (Leader only) |
| GET | `/` | List all requests |
| GET | `/:id` | Request details + approval status |
| POST | `/approve/:tokenId` | Member approves/rejects with token |
| POST | `/:id/disburse` | Officer disburses approved request |

### Finance — `/api/v1/finance`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/disburse` | Disburse funds to wallet |
| GET | `/wallets/:id` | Wallet details |
| GET | `/wallets/:id/transactions` | Transaction ledger |
| GET | `/wallets/:id/reconcile` | Balance reconciliation |
| GET | `/groups/:groupId/wallets` | Group wallets |
| GET | `/budget-analysis/:applicationId` | Budget vs actual |

### Projects — `/api/v1/projects`
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | List projects |
| GET | `/inactive` | Stalled projects (>30 days) |
| GET | `/:id` | Project with milestones |
| PATCH | `/:id/start` | Start project |
| POST | `/:id/milestones` | Add milestone |
| PATCH | `/:id/milestones/:mid` | Update milestone |
| PATCH | `/:id/milestones/:mid/complete` | Complete milestone |
| POST | `/:id/evidence` | Upload evidence |

### Analytics — `/api/v1/analytics`
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/overview` | System-wide dashboard |
| GET | `/districts` | District performance |
| GET | `/group-rankings` | Top group rankings |
| GET | `/grant-utilization` | Grant usage report |
| GET | `/fraud-risk` | Fraud risk summary |
| GET | `/categories` | Category statistics |

### Fraud — `/api/v1/fraud`
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/alerts` | All fraud alerts |
| PATCH | `/alerts/:id/resolve` | Resolve alert |
| POST | `/check/user/:id` | Run user fraud check |
| POST | `/check/withdrawal/:id` | Run withdrawal fraud check |

### Audit — `/api/v1/audit`
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | Immutable audit trail (filter by entity/actor/action/date) |

---

## Withdrawal Approval Flow

The withdrawal system is the most critical security feature:

```
1. GROUP LEADER creates withdrawal request
   → Amount locked in wallet
   → Unique encrypted token generated for EVERY member

2. EACH MEMBER receives:
   → Email notification with unique token
   → SMS notification with token
   → In-app notification (WebSocket)

3. MEMBER logs in and calls POST /api/v1/withdrawals/approve/:tokenId
   → Provides their raw token
   → Selects APPROVED or REJECTED (with reason)
   → Token is single-use, time-limited (72h), bcrypt-hashed in DB

4. SYSTEM checks:
   ✗ Any rejection? → Entire request REJECTED (funds unlocked)
   ✓ All members approved? → Status → APPROVED (ready for disburse)

5. FINANCIAL OFFICER calls POST /api/v1/withdrawals/:id/disburse
   → Final fraud check (score < 70)
   → Funds deducted from wallet
   → Transaction created with PRN
   → Audit log entry created
   → Group leader notified
```

**Automatic blocking conditions:**
- Any member has not approved
- Any single rejection exists
- Group not verified
- Fraud risk score ≥ 70
- Token expired or reused
- Wallet balance insufficient

---

## Environment Variables

See `.env.example` for all variables. Required:

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://user:pass@host:5432/dbname
JWT_SECRET=min-32-char-random-string
JWT_REFRESH_SECRET=different-min-32-char-random-string
ENCRYPTION_KEY=exactly-32-characters-here!!!!!
```

---

## Database Schema

Key tables (see `prisma/schema.prisma` for full schema):

| Table | Description |
|-------|-------------|
| `users` | All system users with roles and fraud scores |
| `refresh_tokens` | JWT refresh token store |
| `device_sessions` | IP/device tracking |
| `categories` | Dynamic group categories (hierarchical) |
| `groups` | Community groups with performance scores |
| `group_members` | Group membership (one user = one group) |
| `group_member_history` | Full member history log |
| `grants` | Grant programs with eligibility rules |
| `applications` | Grant applications with reviews |
| `projects` | Auto-created per approved application |
| `milestones` | Project milestones with budget tracking |
| `evidence_files` | Photos/videos/docs with GPS metadata |
| `wallets` | Per-application group wallets |
| `transactions` | Full financial ledger (immutable) |
| `prn_records` | Payment Reference Numbers |
| `withdrawal_requests` | Withdrawal requests |
| `approval_tokens` | Per-member encrypted approval tokens |
| `fraud_alerts` | Fraud detection alerts |
| `user_blacklists` | User blacklist records |
| `group_blacklists` | Group blacklist records |
| `notifications` | Multi-channel notification log |
| `audit_logs` | Immutable system audit trail |

---

## Deployment Guide

### Production Checklist

```bash
# 1. Set strong secrets
JWT_SECRET=$(openssl rand -base64 32)
JWT_REFRESH_SECRET=$(openssl rand -base64 32)
ENCRYPTION_KEY=$(openssl rand -base64 24 | head -c 32)

# 2. Build Docker image
docker build -t gov-grants-system:latest .

# 3. Deploy with Docker Compose
docker-compose up -d

# 4. Run migrations (first deploy)
docker-compose exec app npx prisma migrate deploy

# 5. Seed (first deploy only)
docker-compose exec app npx ts-node prisma/seed.ts

# 6. Verify health
curl http://localhost:3000/health/ping
```

### Reverse Proxy (nginx example)
```nginx
server {
    listen 443 ssl;
    server_name api.grants.gov.ug;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Scaling
```bash
# Scale app instances (stateless)
docker-compose up -d --scale app=3

# Note: For multi-instance, configure a shared Redis cache
# and update WebSocket adapter to use Redis adapter
```

---

## Default Credentials

> ⚠️ **Change all passwords immediately after first login in production.**

| Role | Email | Password |
|------|-------|----------|
| Super Admin | superadmin@grants.gov.ug | Admin@12345 |
| Government Admin | gov.admin@grants.gov.ug | Admin@12345 |
| Ministry Officer | ministry@grants.gov.ug | Admin@12345 |
| Financial Officer | finance@grants.gov.ug | Admin@12345 |
| Auditor | auditor@grants.gov.ug | Admin@12345 |
| District Officer | district@grants.gov.ug | Admin@12345 |
| Group Leader | leader@example.com | Admin@12345 |
| Member 1 | member8@example.com | Admin@12345 |

---

## Swagger API Docs

Available at **http://localhost:3000/api/docs** (disabled in production).

1. Click **Authorize** in Swagger UI
2. Login via `/api/v1/auth/login` to get `accessToken`
3. Enter `Bearer <accessToken>` in the auth dialog
4. All endpoints are now accessible

---

## License

Government ICT — Internal Use Only
