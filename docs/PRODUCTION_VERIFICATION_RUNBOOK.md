# DHANDLY — Production Verification Runbook

Run these commands from a **network-enabled terminal** outside the sandbox:

## 1. Live Health Check
```powershell
Invoke-WebRequest -Uri "https://dhandly.vercel.app/api/health" -UseBasicParsing | Select-Object StatusCode, Content
```

## 2. Live Geniffy + Gemini Cross-Session & Isolation Tests
```powershell
$env:LIVE_VERIFY="true"
npm test -- tests/live-ai-geniffy.test.ts
```

## 3. PostgreSQL Multi-Connection Concurrency Tests
```powershell
$env:TEST_DATABASE_URL="postgresql://user:pass@localhost:5432/dhandly_test"
npm test -- tests/postgres-concurrency.test.ts
```

## 4. Dependency Security Audit & PDF Fontkit Install
```powershell
npm audit --omit=dev
npm install @pdf-lib/fontkit
```
