<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

## Project Rules — 纠结圆桌（知乎黑客松 S3）

### 1. Official References
- Complete product plan & sprint schedule: `docs/plan.md`
- Official Zhihu Open Platform HTTP API, OAuth, and Hackathon rules: `.agents/skills/zhihu/references/`
  - `http-api.md` — Bearer auth, `zhihu_search`, `global_search`, `hot_list`, `question_recommendations`, `question_answers`, `quota`, `zhida`
  - `hackathon.md` — S3 official criteria, weights, deliverables, submission checklist
  - `hackathon-oauth.md` & `hackathon-user-profile-api.md` — OAuth login & `/user` profile

### 2. Hard Security & Compliance Rules
- **Server-only secrets**: `ZHIHU_ACCESS_SECRET`, `ZHIHU_OAUTH_APP_KEY`, OAuth `access_token`, and `LLM_API_KEY` MUST stay in server-side Route Handlers / `src/lib/` only. Never expose them in client components, responses, logs, screenshots, or demo videos.
- **Lossless `uid` parsing**: Zhihu OAuth `/user` returns 64-bit integer `uid` that may exceed `Number.MAX_SAFE_INTEGER`. Parse raw JSON text losslessly into string before storing/passing.
- **No fabricated experiences**: Every claim made by a roundtable "过来人" seat MUST cite a real `sourceId` returned by Zhihu APIs and pass `verifyCitations()` in `src/lib/roundtable/citation.ts`. Ungrounded claims must be downgraded to host speculation.
- **Honest degradation**: On Zhihu `30001` (rate limit / quota exhausted), empty results, or upstream errors, fall back cleanly to preset packs (`data/presets/`) or show clear user-facing error notices—never fake live data silently.
- **Pre-launch privacy**: Do not publish the repo or public demo URL before **2026-12-05 10:00 CST**.
- **Liu Kanshan IP**: Assets under `public/assets/kanshan/` are for hackathon use only (no commercial use post-competition).

### 3. Quota Discipline
- `zhihu_search`: 5,000/day, `Count` max 10
- `hot_list`: 100/day — cache at least 1 hour
- `zhida` (`v1/chat/completions`): 100/day — optional enrichment only; auto-hide when exhausted
- Always route Zhihu API calls through `src/lib/zhihu/client.ts` with LRU caching enabled.

### 4. Multi-Agent Ownership Boundaries
- **Backend / Zhihu Agent**: `src/lib/zhihu/`, `src/lib/cache/`, `src/app/api/`
- **Frontend Agent**: `src/app/`, `src/components/`
- **Prompt / Eval Agent**: `src/lib/roundtable/`, `data/eval/`, `scripts/`
- **QA Agent**: `**/__tests__/`, submission checklist verification
- Always log major milestones in `devlog/` as originality evidence.
