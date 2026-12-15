# README.md

Calendar-based schedule management app.  
チョコスケ - 家族で共有するカレンダーアプリ。

## Development

The frontend is served at `/` and the API at `/api` on the same origin, in development and in
production. Run both dev servers and open the frontend's URL; it proxies `/api` to the backend
(`localhost:8787`):

```bash
vp run dev-b   # backend
vp run dev-f   # frontend
```

In production, the backend runtime serves both: the Worker (`apps/backend-worker`) serves the
frontend build as static assets, and the Node.js server (`apps/backend-node`) serves it with
`serveStatic`. Both list `frontend` as a workspace dependency, so `vp run -r build` (or `-t` for
one package) builds the frontend once, before them; the Worker's `deploy` builds it itself.

- Check everything is ready:

```bash
vp run ready
```

- Run all tests:

```bash
vp run -r test
```

- Build everything:

```bash
vp run -r build
```

## packages/utils

- Run format/lint/type checks:

```bash
vp run utils#check
```

- Run the tests:

```bash
vp run utils#test
```

## apps/backend

Runtime-agnostic routes and business logic. Run it through `apps/backend-worker` or `apps/backend-node`.

- Run format/lint/type checks:

```bash
vp run backend#check
```

- Run the tests:

```bash
vp run backend#test
```

## apps/backend-worker

Runs `apps/backend` on Cloudflare Workers.

- Debug locally (reloads on changes in `apps/backend` too):

```bash
vp run backend-worker#dev
```

- Build (frontend + dry-run Worker bundle):

```bash
vp run -t backend-worker#build
```

- Deploy (frontend + API, one Worker):

```bash
vp run backend-worker#deploy
```

Secrets (`wrangler secret put <NAME>` in `apps/backend-worker`; locally in `apps/backend-worker/.dev.vars`):
`SESSION_SECRET` (required), `GOOGLE_CLIENT_ID` (also `VITE_GOOGLE_WEB_CLIENT_ID` in `apps/frontend/.env.local`),
`VAPID_PUBLIC_KEY` (also `VITE_VAPID_PUBLIC_KEY`), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and
`DIARY_SECRET` (the seed of every diary key, e.g. `openssl rand -base64 32`; never change it once diaries are stored).

### DIARY_SECRET の設定

日記の保存と参照には `DIARY_SECRET` の設定が必要です。値には長いランダム値（例: `openssl rand -base64 32` で生成した値）を使用してください。

- ローカル: `apps/backend-worker/.dev.vars` に `DIARY_SECRET=<生成した値>` を設定します。
- 本番: `apps/backend-worker` ディレクトリで `wrangler secret put DIARY_SECRET` を実行し、値を設定します。
- 未設定のあいだ、日記の保存と参照はエラーになります。
- **一度日記を保存したら、この値は変更も紛失もできません。** 値が変わると全員の日記が読めなくなるため、安全な場所に控えて保管してください。

- Regenerate Workers binding types:

```bash
vp run backend-worker#cf-typegen
```

## apps/frontend

- Run format/lint/type checks:

```bash
vp run frontend#check
```

- Run the tests:

```bash
vp run frontend#test
```

- Run the dev server:

```bash
vp run frontend#dev
```

- Build:

```bash
vp run frontend#build
```

- Preview the production build:

```bash
vp run frontend#preview
```
