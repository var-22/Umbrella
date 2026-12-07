# The Learning Umbrella

School-to-parent WhatsApp messaging, built from the *Rising School Umbrella* flow:

Login → role select → groups → compose (or AI draft) → teacher messages go to admin approval → WhatsApp (Baileys) → one-to-one sends to each parent → status tracking and history.

- **server/**: Node.js + Express, SQLite (built-in `node:sqlite`), Baileys (WhatsApp Web), Claude API for AI drafts
- **client/**: React + Vite, a mobile-first UI that follows the dashboard design

## Run it

```bash
npm run install:all
cp server/.env.example server/.env   # add ANTHROPIC_API_KEY for "Write with AI"
npm run dev                          # API on :4000, app on http://localhost:5173
```

Production: `npm run build && npm start` serves the app and API together on http://localhost:4000.

Requires Node 22.13 or later (Node 24 recommended).

### With Docker

```bash
cp server/.env.example server/.env   # optional: ANTHROPIC_API_KEY etc.
docker compose up -d --build         # http://localhost:4000
docker compose logs -f               # view logs
docker compose down                  # stop (data is kept)
```

The database and the saved WhatsApp login live in the `umbrella-data` volume, so they survive rebuilds. `docker compose down -v` deletes them.

**Default logins** (change them in Settings → Staff):

| Account | Password | Roles |
|---|---|---|
| admin@school.com | admin123 | admin + teacher (shows role select) |
| teacher@school.com | teacher123 | teacher (classes: Grade 1, Grade 2) |

## AI message writing

Compose → **Write with AI** offers two models:

- **Gemma 4** (open-source, free, private): runs on this computer through [Ollama](https://ollama.com). One-time setup: install Ollama, then `ollama pull gemma4:e2b` (4.27 GB). The Docker container reaches it at `host.docker.internal:11434`. It takes about 10 s per message, plus about a minute the first time while the model loads. It unloads after 10 minutes idle to free memory.
- **Claude** (optional cloud AI): set `ANTHROPIC_API_KEY` in `server/.env`.

Settings: `OLLAMA_URL`, `OLLAMA_MODEL` (for example `gemma4:e4b` for the larger, better model if the computer has the memory).

## App colours

Settings → **App colour** has seven colours: Sunset, Ocean Blue, Royal Purple, Emerald, Rose, Golden and Midnight. The whole app recolours instantly, and the choice is remembered on each phone.

## Linking WhatsApp

Sign in as an admin and open Settings → WhatsApp connection → Show QR code. On the school phone, open WhatsApp → Linked devices → Link a device, then scan the code. The session is saved in `server/data/wa-auth`, so you only scan once. It reconnects on its own, and if the phone logs out, admins get a notification to scan again.

Messages wait in the queue until WhatsApp is connected. Each parent gets an individual message, sent 4–9 s apart (`SEND_DELAY_MIN_MS` / `SEND_DELAY_MAX_MS`). Numbers that aren't on WhatsApp are marked failed.

> Baileys is an unofficial WhatsApp Web client, not the WhatsApp Business API. Sending a lot can get the number restricted, so keep volumes sensible.

## Roles

| | Admin | Teacher |
|---|---|---|
| Groups | Every group; assign teachers, merge, archive | Only groups they created or were assigned to; own classes only |
| Messages | Send now or schedule, no approval needed | Save draft → Submit to Admin → approve / edit and approve / reject with comment |
| WhatsApp | Link and unlink the number | View status |
| History | Every message | Their own messages |

## Data

Everything is stored in `server/data/umbrella.db` (SQLite). Back up the `server/data/` folder to keep both the data and the WhatsApp session.

CSV import columns: Student name, Class, Section, Roll no, Parent name, WhatsApp number. A header row is detected automatically. For Excel files, save as CSV first. 10-digit numbers get `DEFAULT_COUNTRY_CODE` (91) added in front.
