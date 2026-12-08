# goodwill.thriftly.com workshop site

The site for the "Goodwill Operating System" AI workshop. Served by `server.js` (Node, no dependencies). Deployed on Railway from the `workshop-site` branch.

Run: `npm start` (port from `PORT`, default 3000). Health check: `/health`.

## Pages

| Address | What it is |
|---|---|
| `/` | Prompts, three skill files and words to know |
| `/one-pager` | The printable one-pager (`/one-pager.pdf` for the PDF) |
| `/skill` | The interview skill, with its text in the page |
| `/new` | The voice interview anyone can use. It asks for an email. |
| `/whitaker`, `/fitzpatrick`, `/herr` | The voice interview for one leader. People and agent ids are in `people.json`. |
| `/nps` | The two-question survey. `/nps?s=9` opens it with 9 picked (the links in the survey email). |
| `/talks/<TALKS_KEY>` | Andy's private page: survey answers, then saved talks with Copy and Copy and email |
| `/talks/<TALKS_KEY>/emails` | Who talked and on which day, one per line, for sending the survey |

`/march` and `/deck` redirect to the March 2026 workshop deck. Any other single word, like a last name with no page, goes to `/new`.

## The voice interview (`first-version.html`)

One page template for `/new` and each leader. The server fills `{{TITLE}}`, `{{KICKER}}`, `{{OPEN}}`, `{{AGENT_ID}}` and `{{SLUG}}`. The call runs on ElevenLabs. Each agent's prompt lives in ElevenLabs, never in this repo or in the page.

- ElevenLabs takes at most 5 files in one message. The page sends context in groups of 5 and waits for the AI between groups.
- The page saves the talk to `POST /save` when the talk ends, when the call drops, and when the tab hides or closes with unsaved lines. A failed save retries. A reload in the middle of a talk offers Keep talking.
- ElevenLabs gets a random id for each talk, never the email.

## What the server keeps

Everything is under `DATA_DIR`, one small JSON file per record, written to a temp file and renamed.

- `talks/<id>.json`: email (only on `/new`), the talk, the brief and the paste text. Deleted after 30 days.
- `nps/<id>.json`: a random id, a score from 0 to 10 and a comment. No name or email. Kept.

`POST /save` and `POST /nps` take JSON only from the site's own origin, at most 1,000 posts per address per 5 minutes, with size and field caps. Logs hold an id prefix, a state and a size, never an email or words.

## Settings (Railway variables, never in git)

See `.env.example`.

- `DATA_DIR`: where records are kept. On Railway this is the mounted disk, `/data`.
- `TALKS_KEY`: the private page is `/talks/<TALKS_KEY>`. At least 24 characters. With no key the page is off.
- `SITE_ORIGIN`: the only origin posts are accepted from. Default `https://goodwill.thriftly.com`.

## The survey email

`emails/nps-survey.html` and `.txt` are the email that goes out one week after the workshop, as one Gmail draft with people in bcc. Both are served at `/emails/nps-survey.html` and `/emails/nps-survey.txt`, so the session that drafts the email reads the exact text. The numbers in it link to `/nps?s=N`. A number from the email counts only after the person taps, types or moves the mouse on the page, so a mail scanner that opens the link never counts.

## Tests

Python 3 with Playwright (`pip install playwright`, then `playwright install chromium webkit`).

```
python3 test/server_test.py   # the save endpoints and the private page, no browser
python3 test/page_test.py     # the interview page in every state, with a stand-in call
python3 test/survey_test.py   # the survey page
python3 test/leave_test.py    # leaving the page in a call saves the talk, in WebKit and Chromium
```

The page tests never start a real call. They replace the ElevenLabs client with a stand-in (`test/harness.py`).
