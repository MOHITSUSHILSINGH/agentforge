# AgentForge Architecture

## Request path

Browser → React → Express REST API → MongoDB / Redis

## Execution path

React → API → BullMQ → Redis → Worker → Agent Orchestrator → Governance Engine → Tool Registry → external systems

## Governance path

Agent requests a tool
→ validate tool schema
→ identify user/agent permissions
→ calculate risk
→ evaluate policies
→ ALLOW / BLOCK / REQUIRE_APPROVAL
→ execute or create approval
→ audit event

## Planned modules

1. Authentication & multi-tenancy
2. Agent builder
3. Tool registry and tool calling
4. Agent orchestration
5. Governance / RBAC / risk scoring
6. Human approvals
7. Real-time execution logs
8. Audit trail
9. RAG + MongoDB Vector Search
10. Agent memory
11. Prompt-injection defenses
12. MCP integration
13. Evaluations
14. Cost/token analytics
15. Docker + CI/CD + deployment
