# xgpu-frontend

A Gatsby 5, React 18 and Redux Toolkit dashboard for the xgpu backend (`TBS093A/xgpu-backend`, API
v2). The README explains how `/api` is proxied, the layout and the UI tests.

## Rules

1. **One way to talk to the backend.** Each backend resource has one module in `src/services/`, all
   built on `client.js` and `resource.js`. Components never call axios or `fetch` directly. Never
   name a folder `src/api/`: Gatsby builds those files as serverless functions.
2. **One way to hold server state.** Paged resources use `createResourceSlice`
   (`src/redux/createResourceSlice.js`), so do not write a hand-rolled slice for a list. Thunks go
   through `apiThunk.js`.
3. **The backend owns the rules.** Never reimplement permissions, validation or job states in the
   UI; render what the API returns. Job forms come from the workload `params_schema`. When the UI
   needs a new field, the backend adds it first.
4. **Files never go through the backend.** The browser uses the presigned URLs the API returns.
5. **Design system.** Styles live in `src/styles/design` (tokens, components) and `src/styles/app`.
   `xgpu-desktop` keeps a copy of the design system (`npm run sync:design` there), so a change
   here is a change there too. Reuse `src/components/ui` before adding a new widget.
6. **SSR-safe.** `gatsby build` renders every page on the server. Touch `window`, `document` and
   `localStorage` only in effects or behind a `typeof window` check.
7. **User-visible flows have a Playwright scenario** in `e2e/tests/`. A new view or form gets one,
   and a changed flow updates its scenario.
8. **Every call matches the backend contract.** `scripts/check_api_contract.py` checks each call in
   `src/` against `application_v2/openapi.json` on xgpu-backend `develop`. Build paths so the
   checker can resolve them: literals, template literals, or a path helper defined in the same file
   (`const projectPath = (id) => ...`). A call to an endpoint that is not on `develop` yet waits for
   the backend PR, or goes in `api-contract-exceptions.json` with a reason until it lands.

## Commands

```bash
npm ci
XGPU_BACKEND_UPSTREAM=http://localhost:9090 npm run develop   # http://localhost:8000
npm run build                                                # the SSR build CI runs in the image
# API calls vs the backend contract (a local xgpu-backend checkout, or a downloaded openapi.json)
python3 scripts/check_api_contract.py --openapi ../xgpu-backend/application_v2/openapi.json
# UI tests against the image and the released backend (see README "UI tests")
docker build -t xgpu-frontend:e2e . && docker compose -f e2e/compose.yml up -d --wait
cd e2e && npm ci && npx playwright install chromium && npx playwright test
```

## Workflow

- Branch from `develop` (`feat/…`, `fix/…`, `chore/…`). PRs target `develop`, and commits follow
  Conventional Commits with a scope.
- `pre-merge` is the gate. It runs CI policy (SHA-pinned actions), gitleaks, Semgrep, Trivy, the
  API contract check, an image build with an nginx smoke test, and the UI tests (on PRs only with the `e2e` label). The
  backend's `post-merge` also runs these UI tests against each backend candidate.
- `ci-gate.py`, `build-pr-comment.py` and `ci-shared.py` come from
  [TBS093A/xgpu-ci](https://github.com/TBS093A/xgpu-ci), pinned in `.github/ci-shared.lock`.
  Never edit them here: the `shared-ci` check fails on that. Change them in xgpu-ci, then run
  `python3 ci-shared.py update <commit>`. This repository's rows of the PR comment table are in
  `.github/ci-gates.json`.
- The PR description says what changed and why it was done this way. Add a screenshot for visual
  changes. `/review` runs the `reviewer` subagent on the diff.
