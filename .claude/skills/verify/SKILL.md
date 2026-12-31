---
name: verify
description: Prove that a change to this repo works, before you say it is done or open a pull request. Works from a fresh clone, such as a Claude Code cloud session.
---

# Verify a change

## 1. Run the checks

```bash
go vet ./...
go build ./...
go test -count=1 ./...
```

## Run it and look

```bash
PORT=8080 DB_PATH=/tmp/goodwill-dev.db go run .   # health check at /health
```

The repo has no test files yet, so a green `go test` proves nothing. Add a test for what you change. Leave the Twilio settings unset, so that no real text is sent.

## Rules

- Never use production keys, databases or phone numbers here. If a check needs one, say that you skipped it.
- If a check fails, find out whether it also fails on `main`, and say so.
- Report which commands you ran and what they printed. A push to `main` goes live on Railway, so open a pull request instead.
