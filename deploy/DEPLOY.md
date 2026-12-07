# Deploying The Learning Umbrella on Hostinger

This puts the app on your own server with your own web address (for example `https://app.yourschool.in`), so it works 24/7 without your computer or ngrok.

**What you need**
- A Hostinger **VPS, KVM 2** (2 CPU, 8 GB RAM) or bigger. The AI Writer needs the 8 GB.
- A domain name (can be bought on Hostinger too).
- About 30 minutes.

> **Your server already runs other projects?** (e.g. `ai` and `mutual-fund` with their own Caddy)
> Follow **[Shared server (option B)](#shared-server-option-b)** at the bottom instead of steps 1 and 6.

---

## Step 1: Create the server (Hostinger hPanel)

1. hPanel → **VPS** → your KVM 2 plan → **Set up**.
2. Operating system: choose **Ubuntu 24.04** (plain OS, no control panel).
3. Set a **root password** and save it somewhere safe.
4. When it's ready, copy the server's **IP address** from the VPS overview page (looks like `82.112.x.x`).

## Step 2: Point your domain to the server

In hPanel → **Domains** → your domain → **DNS / Nameservers** → **DNS records**, add:

| Type | Name | Points to | TTL |
|---|---|---|---|
| A | `app` | your server IP | 300 |

This makes `app.yourdomain.in` open your server. (Use `@` instead of `app` if you want the main domain.)
It can take 5 to 30 minutes to start working.

## Step 3: Make the upload file (on your Windows computer)

Open PowerShell in the project folder (`C:\Users\varsh\umbrella`) and run **one** of these:

```powershell
# Fresh start on the server (empty app, new admin login from your settings)
powershell -ExecutionPolicy Bypass -File deploy\package.ps1

# OR move everything you have now: students, groups, messages, logins, WhatsApp links
powershell -ExecutionPolicy Bypass -File deploy\package.ps1 -IncludeData
```

With `-IncludeData` the app on your computer is stopped, so the same WhatsApp numbers aren't connected from two places. After that, use only the server.

This creates `deploy\out\umbrella.tgz`.

## Step 4: Upload it to the server

```powershell
scp deploy\out\umbrella.tgz root@YOUR_SERVER_IP:/root/
```

Type `yes` if asked, then the root password.

## Step 5: Log in to the server and unpack

```powershell
ssh root@YOUR_SERVER_IP
```

Then, on the server:

```bash
mkdir -p /opt/umbrella && tar xzf /root/umbrella.tgz -C /opt/umbrella
cd /opt/umbrella
cp deploy/.env.example deploy/.env
nano deploy/.env
```

In the editor, change at least:
- `DOMAIN` → your address, e.g. `app.yourschool.in`
- `ACME_EMAIL` → your email
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` → your admin login (only used on a fresh start)

Save with **Ctrl+O**, **Enter**, then exit with **Ctrl+X**.

## Step 6: Run the setup (one command)

```bash
sudo bash deploy/setup.sh
```

It installs Docker, turns on the firewall, adds swap memory, restores your data (if you used `-IncludeData`), starts the app, downloads the AI Writer model (about 4.3 GB) and sets up a nightly backup.
It takes about 10 to 15 minutes the first time.

When it says **All done!**, open `https://app.yourschool.in`.

## Step 7: After it's live

1. **Sign in** as admin.
2. **WhatsApp**: if you started fresh, every staff member opens **Settings → My WhatsApp**, enters their number and types the code in WhatsApp.
   If you moved your data, the links usually carry over; if a number shows "not linked", just link it again.
3. **Phones**: open the new address on each phone and **Install** the app again (the old ngrok one won't work any more). Turn on notifications in Settings.
4. Change any default passwords in **Settings → Staff & roles**.

---

## Everyday commands (on the server, in `/opt/umbrella/deploy`)

| What | Command |
|---|---|
| See the app's log | `docker compose -f docker-compose.prod.yml logs -f umbrella` |
| Restart the app | `docker compose -f docker-compose.prod.yml restart umbrella` |
| Make a backup now | `bash backup.sh` (saved in `/root/umbrella-backups`) |
| Restore a backup | `bash restore-data.sh /root/umbrella-backups/<file>.tgz` |
| Check memory / disk | `free -h` and `df -h` |

Backups run automatically every night at 2:30 am and the last 14 are kept.
Download one to your computer now and then: `scp root@YOUR_SERVER_IP:/root/umbrella-backups/<file>.tgz .`

## Updating the app later

1. On your computer: `powershell -ExecutionPolicy Bypass -File deploy\package.ps1` (without `-IncludeData`).
2. Upload: `scp deploy\out\umbrella.tgz root@YOUR_SERVER_IP:/root/`
3. On the server:
   ```bash
   tar xzf /root/umbrella.tgz -C /opt/umbrella
   cd /opt/umbrella/deploy && bash update.sh
   ```
   Your `deploy/.env` and all data are kept. A backup is made before every update.

## If something goes wrong

| Problem | Fix |
|---|---|
| Site doesn't open / certificate error | The DNS record may not be active yet. Check with `ping app.yourschool.in`: it must show your server IP. Then `docker compose -f docker-compose.prod.yml restart caddy`. |
| AI Writer says "getting ready" | First answer after a restart takes ~30 s while the model loads. Check it's downloaded: `docker compose -f docker-compose.prod.yml exec ollama ollama list` |
| WhatsApp won't link | Link again from **My WhatsApp**. The code must be typed on the phone whose number you entered. |
| Out of memory | `free -h`. The AI uses up to 6 GB; a bigger plan (KVM 4) gives more room. |

## What's on the server

| Part | Container | What it does |
|---|---|---|
| Web + HTTPS | `umbrella-web` (Caddy) | Your domain with a free, auto-renewing certificate |
| App | `learning-umbrella` | Screens, database, WhatsApp sending, notifications |
| AI Writer | `umbrella-ai` (Ollama + Gemma) | Writes messages; runs on the server, nothing is sent to outside AI services |

All app data (database, WhatsApp links, uploaded photos, notification keys) lives in the Docker volume `umbrella_umbrella-data`.

---

## Shared server (option B)

For a VPS that already runs other projects (your `ai` and `mutual-fund`), upgraded to **KVM 2 (8 GB)**.
The app goes through your **existing Caddy**, and Gemma only uses memory while it is writing.

**Before you start**
1. **Take a snapshot** in hPanel → VPS → **Snapshots & backups** → *Create snapshot* (a full copy of the server to go back to).
2. **Upgrade the plan** in hPanel → VPS → **Upgrade** → **KVM 2**. Your projects and data stay; the server restarts once.
3. Add the DNS **A record** for your domain (Step 2 above).

**Then**
1. Steps 3–5 above (make the upload file, upload it, unpack, fill in `deploy/.env`).
2. Run the shared setup instead of `setup.sh`:
   ```bash
   sudo bash deploy/setup-shared.sh
   ```
   It finds your existing Caddy by itself, adds your domain to it (after making a backup and checking it), and reloads Caddy without downtime for your other sites. It does **not** touch your other projects or the firewall.

**How memory is protected**

| Setting | What it does |
|---|---|
| Gemma unloads 2 minutes after the last AI message | Uses 0 GB most of the day |
| Gemma does not load when the app starts | Only when a teacher opens Compose |
| If the server runs out of memory, Gemma is stopped first | `ai` and `mutual-fund` stay up; the teacher sees "try again" |
| Gemma capped at 5.5 GB, the app at 768 MB | Neither can take the whole server |
| 4 GB swap | Short peaks pass without problems |

The first AI message after a quiet period takes ~20–40 s longer while Gemma loads.

**Undo** (if you ever want to remove the app):
```bash
cd /opt/umbrella/deploy && docker compose -f docker-compose.shared.yml down
```
Then delete the block between `# >>> learning-umbrella` and `# <<< learning-umbrella` in the Caddyfile (a backup `*.before-umbrella.*` is next to it) and run `docker exec <caddy-container> caddy reload --config /etc/caddy/Caddyfile`.
