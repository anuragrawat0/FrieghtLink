# AGENTS.md — Rules for every FreightLink coding agent

Read this file first, then `docs/CONTEXT.md`. Read the other docs only for the sections your task touches.

## 1. Source of truth
- `docs/CONTEXT.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md` and `docs/WORKFLOW.md` define the architecture, data model, API and business rules.
- Do not invent or redesign architecture, tables, fields, enums, endpoints, status names, error codes or socket events.
- If a contract is wrong or missing something, stop and report a **Contract Change Request** (section 8). Do not work around it silently.
- If a requirement is ambiguous, choose the simplest option that fits the docs, and list it under "Assumptions" in your report.

## 2. Scope
- Do only the task you were given. No extra features, refactors, dependencies or "improvements".
- Demo scope only. Never add microservices, Kubernetes, cloud storage, extra databases, queues, caches, Stripe Connect, real payouts, GPS hardware, external verification APIs or ML/AI ETA.
- Do not add an npm dependency unless the task requires it. Name and justify every new one in your report.

## 3. Ownership
- **Builder (Sol) is also the integrator.** For each task, Sol wires its own work end to end: module registration, Next.js routes and pages, links, and `lib/` helpers. A feature counts as done only when it works in the running app. Never leave wiring as an "Integrator request".
- Integrator-owned files: `apps/api/prisma/**`, `apps/api/src/plugins/**`, `apps/api/src/shared/**`, the server/app bootstrap and module registration, `compose.yaml`, root and workspace `package.json`, `.env.example`, `docs/**`. Sol edits these only as far as the task needs, and lists every change under "Changed files". Schema and `docs/**` changes still go through a Contract Change Request.
- Reviewers (DeepSeek, Opus) never edit app code or integrator files. DeepSeek edits only test files.
- Call other modules only through their exported services, as CONTEXT.md describes. Never query another module's tables directly.

## 4. Backend rules
- Fastify only. Never use Next.js API routes.
- Use the shared utilities. Never write your own JWT, auth guard, error envelope, Prisma client, transaction/retry helper, upload storage or socket server.
- Every route has a Fastify JSON schema for its input and its response. Reject unknown fields. Return only the DTO fields listed in API_CONTRACTS.md.
- Check roles and ownership in the service layer, not only in the route.
- Use one shared transaction for dependent writes (shared helper, Serializable). No network or file I/O inside a transaction.
- Emit socket events only after the commit succeeds, using the shared emit helpers.
- Money is integer USD cents. Timestamps are UTC ISO 8601. IDs are UUIDs.
- Never log passwords, tokens, file contents or Stripe secrets. Never commit secrets.

## 5. Frontend rules
- Next.js is UI only. Call Fastify through `apps/web/src/lib` (REST and socket clients).
- REST is authoritative. Socket events are triggers to refetch.
- Keep the UI simple and functional. No design systems or animation libraries unless the task asks for them.

## 6. Naming
- PascalCase for models and types. camelCase for fields and JSON. Plural kebab-case for REST paths. UPPER_SNAKE_CASE for enums and error codes. Match the docs exactly.

## 7. Testing and honesty
- Add tests for your module: the happy path, auth/ownership denials, validation errors, and any concurrency or replay case WORKFLOW.md names for it.
- Run `npm test` (and the build or typecheck) before reporting.
- **Never claim a check passed unless you ran it.** If you couldn't run it, mark it `NOT RUN` with the reason.
- Do not delete, skip or weaken existing tests to make them pass.
- Keep real tests in `apps/api/test/<module>/`. Turn any useful one-off check you wrote into a proper test there. Delete scratch scripts, temp files and leftover Docker resources before you report.

## 8. Report format (keep it short)
```
## Task
<one line>
## Changed files
- path — what changed
## Checks
- command → PASS / FAIL / NOT RUN (reason)
## Assumptions
- …
## Contract Change Requests
- doc + section → proposed change → why   (or "None")
## Integrator requests
- file → exact change needed               (or "None")
## Known issues
- …                                        (or "None")
```
Do not paste full files into the report. Give diff summaries only.

## 9. Token discipline
- Read only the files and doc sections you need.
- Don't restate the docs or the task back. Don't explain obvious code.
- Ask a question only if you are genuinely blocked. Otherwise proceed and record the assumption.

## 10. Docker hygiene
- The dev stack uses the fixed Compose project name `freightlink`. Never run `down -v` on it, and never delete its `postgres_data` or `uploads_data` volumes.
- Throwaway and test runs always use the fixed project name `freightlink-smoke` (with `compose.test.yaml`). Never invent a new or unique project name, and never touch `freightlink` from a test run.
- Always finish a throwaway run with `docker compose -p freightlink-smoke -f compose.test.yaml down -v --rmi local`, even if checks failed.
- Rebuild in place with `docker compose up --build`. Don't tag new images per run, and don't create extra Compose projects, images, containers or volumes without reason.
- Never run `docker system prune`, `docker volume prune` or similar global cleanup commands. They touch the user's other projects.
- Report any Docker resources you created and didn't remove under "Known issues".

## 11. Reviewers (DeepSeek tests each phase, Opus reviews each phase PR)
- Review only the diff, against the docs and this file.
- DeepSeek: every BLOCKER or MAJOR issue must include evidence, either a failing test you wrote and ran or the exact contract line it breaks. Report anything without evidence as `UNVERIFIED`.
- Max 2 review→fix rounds per phase. After that, list what's left as known issues and move on.
- Opus: review the phase diff (`git diff master...HEAD`) plus DeepSeek's final report. Report BLOCKERs for that phase, plus any risk that crosses modules (contract drift, broken invariants). Leave MINOR issues for the end.
- Output a numbered list of issues, each with: severity (`BLOCKER` / `MAJOR` / `MINOR`), file:line, the problem, and a suggested fix. No rewrites.
- Focus on authorization, transactions and race conditions, money calculations, contract mismatches and missing tests. Skip style unless it breaks the conventions above.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
