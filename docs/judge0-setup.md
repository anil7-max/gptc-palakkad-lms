# Sandboxed Code Execution Setup (Judge0 / Piston)

Student code **never** executes on the Next.js server. All C, Python, and Java submissions run inside an isolated sandbox with CPU, memory, and disabled-network constraints.

## Option A — Local Docker Judge0 CE (Recommended for Viva / Offline Demos)

1. Start Judge0 CE with Docker Compose:
   ```bash
   docker compose -f docker/judge0-compose.yml up -d
   ```
2. Set in `.env.local`:
   ```env
   CODE_RUNNER_PROVIDER=judge0
   JUDGE0_API_URL=http://localhost:2358
   ```

## Option B — Managed Judge0 or Piston Endpoint

Set either:
```env
CODE_RUNNER_PROVIDER=judge0
JUDGE0_API_URL=https://judge0-ce.p.rapidapi.com
JUDGE0_API_KEY=your-key
```
or:
```env
CODE_RUNNER_PROVIDER=piston
PISTON_API_URL=https://emkc.org/api/v2/piston
```
