# AgentForge

AI Agent Development & Governance Platform.

## Architecture

React + TypeScript frontend → Express API → MongoDB / Redis → BullMQ Worker → AI provider

### Monorepo

- `client/` — React + Vite + TypeScript frontend
- `server/` — Express + TypeScript REST API
- `worker/` — BullMQ execution worker
- `shared/` — shared TypeScript types
- `docker-compose.yml` — local Redis
- `.env.example` — environment configuration

## Prerequisites

- Node.js 20+ (LTS recommended)
- npm
- Git
- Docker Desktop
- MongoDB Atlas account
- OpenAI API key

## Quick start

```bash
npm install
npm run install:all
npm run dev
```

The client runs on `http://localhost:5173` and the API on `http://localhost:5000`.

For Redis:

```bash
docker compose up -d redis
```

Copy `.env.example` to `server/.env` and fill in your MongoDB, JWT, Redis and AI settings.

## Current starter functionality

- Health endpoint
- TypeScript Express API
- React dashboard shell
- Agent CRUD API foundation
- MongoDB connection foundation
- Redis/BullMQ worker foundation
- Socket.IO foundation
- Shared Agent / Execution / Governance types
- Environment validation
- Docker Redis

The later project phases will add authentication, full agent execution, tool calling, governance policies, approvals, RAG, memory, MCP, evaluations, audit analytics and deployment.
