# Deploy with GitHub → Hostinger (step by step)

How it works:

```
your computer ──git push──▶ GitHub ──builds the app──▶ GitHub Packages (ghcr.io)
                                                              │
                         Hostinger VPS ◀──downloads the finished app──┘
```

GitHub does the heavy build, so your small server only downloads and runs the app. Your other projects (`ai`, `mutual-fund`) are not touched; the app goes through their existing Caddy.

**Never goes to GitHub:** `server/.env` (your Gemini key), `deploy/.env`, the database, WhatsApp logins, uploaded photos. These are excluded by `.gitignore`.

---

## Before you start (once)

- [ ] **Snapshot** your VPS: hPanel → VPS → *Snapshots & backups* → **Create snapshot**.
- [ ] A **domain** for the app, e.g. `app.yourschool.in`.
- [ ] A **GitHub account** (github.com).
- [ ] Your **Gemini API key** (aistudio.google.com/apikey).

---

## Step 1: Create an empty GitHub repository

1. github.com → **+** (top right) → **New repository**.
2. Name: `learning-umbrella`.
3. Choose **Private**.
4. Don't tick "Add a README" (leave it empty) → **Create repository**.

## Step 2: Push the project from your computer

In **PowerShell**:

```powershell
cd C:\Users\varsh\umbrella
git init -b main
git add .
git status
```

Check the list: there must be **no** `.env` files and no `data` folders. Then:

```powershell
git commit -m "The Learning Umbrella"
git remote add origin https://github.com/YOUR-GITHUB-NAME/learning-umbrella.git
git push -u origin main
```

The first push opens a browser window to sign in to GitHub. Allow it.

## Step 3: Wait for GitHub to build the app

1. Open your repository on GitHub → **Actions** tab.
2. "Build app image" runs (about 3–5 minutes). Wait for the **green ✓**.
3. Your finished app is now at: `ghcr.io/your-github-name/learning-umbrella:latest` (all lowercase).

If it shows a red ✗, click it to see the error.

## Step 4: Make a token so the server can download it

1. GitHub → your photo → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)** → **Generate new token (classic)**.
2. Note: `hostinger server`. Expiration: *No expiration* (or 1 year).
3. Tick **`repo`** and **`read:packages`** only.
4. **Generate token** and copy it (starts with `ghp_`). You'll only see it once; keep it safe.

## Step 5: Point your domain to the server

Hostinger hPanel → **Domains** → your domain → **DNS records** → add:

| Type | Name | Points to | TTL |
|---|---|---|---|
| A | `app` | `187.127.146.177` | 300 |

## Step 6: Log in to the server and download the project

Open a terminal on the server: hPanel → VPS → **Browser terminal** (easiest), or from PowerShell `ssh root@187.127.146.177`.

```bash
# let the server download your private app from GitHub
docker login ghcr.io -u YOUR-GITHUB-NAME
# Password: paste the token from step 4

# download the project (setup scripts + settings template)
git clone https://github.com/YOUR-GITHUB-NAME/learning-umbrella.git /opt/umbrella
# Username: your GitHub name.  Password: paste the same token
cd /opt/umbrella
```

## Step 7: Fill in the settings

```bash
cp deploy/.env.example deploy/.env
nano deploy/.env
```

Change these lines:

| Setting | KVM 1 (4 GB, your current server) | KVM 2 (8 GB) |
|---|---|---|
| `DOMAIN` | `app.yourschool.in` | same |
| `ACME_EMAIL` | your email | same |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | your admin login (fresh start only). **Required, 8+ characters**: the app won't start on an empty database without it | same |
| `UMBRELLA_IMAGE` | `ghcr.io/your-github-name/learning-umbrella:latest` | same |
| `UMBRELLA_MEM_LIMIT` | `384m` | `512m` |
| `AI_PROVIDERS` | **`gemini`** (no room for Gemma) | `gemini,gemma` (Gemma as backup) |
| `GEMINI_API_KEY` | your Gemini key | same |

Save: **Ctrl+O**, **Enter**, then **Ctrl+X**.

## Step 8 (optional): Bring your current data

Do this to keep the students, groups, messages, logins and WhatsApp links you have now. Skip it for a fresh start.

On **your computer** (PowerShell). This stops the app on your computer, so WhatsApp isn't connected from two places:

```powershell
cd C:\Users\varsh\umbrella
docker stop learning-umbrella
docker run --rm -v umbrella_umbrella-data:/data:ro -v "${PWD}\deploy:/out" alpine tar czf /out/umbrella-data.tgz -C /data .
scp deploy\umbrella-data.tgz root@187.127.146.177:/opt/umbrella/deploy/
```

The setup in the next step finds this file and restores it automatically.

## Step 9: Run the setup

On the **server**:

```bash
cd /opt/umbrella
sudo bash deploy/setup-shared.sh
```

It finds your existing Caddy, adds 4 GB swap, downloads the app from GitHub, restores your data (if you did step 8), adds your domain to Caddy (with a backup and a check first) and sets up nightly backups. About 5 minutes (longer with Gemma on KVM 2, because it downloads 4.3 GB).

When it says **All done!**, open `https://app.yourschool.in`.

## Step 10: After it's live

1. Sign in as admin.
2. **WhatsApp:** each staff member → **Settings → My WhatsApp** → enter their number → type the code in WhatsApp. (If you brought your data, the links may already work.)
3. **Phones:** open the new address and **Install** the app again (the old ngrok one stops working). Turn on notifications in Settings.
4. Change any default passwords in **Settings → Staff & roles**.

---

## Updating the app later

On **your computer**, after making changes:

```powershell
cd C:\Users\varsh\umbrella
git add .
git commit -m "describe the change"
git push
```

Wait for the green ✓ in GitHub **Actions**, then on the **server**:

```bash
cd /opt/umbrella
git pull
bash deploy/update.sh
```

`update.sh` makes a backup first, then downloads the new version and restarts the app. Your data and settings are kept.

---

## Security built in

- **Sign-in protection:** 10 wrong passwords in 15 minutes (from one computer, or on one account) blocks more tries for 15 minutes.
- **Passwords:** at least 8 characters; common ones like `12345678` or `admin123` are refused. Changing your password signs you out on every other device. When an admin resets someone's password, that person is signed out.
- **Sign-ins expire** after 30 days without use (`SESSION_DAYS` in `deploy/.env`).
- **No default logins on the server:** no `admin123` admin and no demo teacher.
- **Uploads are checked by their content**, not only their name, so a web page or program can't be uploaded as a "photo".
- **Browser protection headers** (Content-Security-Policy, no framing, HTTPS-only) and no internal error details shown to visitors.
- **AI Writer limit:** 20 drafts a minute per person, to protect your Gemini/Claude quota.
- **Staff list** (emails and phones) is visible to admins only.
- **Container:** the app runs as a normal user with no extra Linux privileges and is reachable only through Caddy (HTTPS).
- **Backups** (`/root/umbrella-backups`) are readable by root only, because they contain the WhatsApp logins.
- **Never in GitHub:** `.env` files, API keys, the database, WhatsApp logins and uploads (see `.gitignore`).

## Everyday commands (server, in `/opt/umbrella/deploy`)

| What | Command |
|---|---|
| App log | `docker compose -f docker-compose.shared.yml logs -f umbrella` |
| Is it running? | `docker ps` (look for `learning-umbrella`) |
| Memory | `free -h` and `docker stats --no-stream` |
| Backup now | `bash backup.sh` (saved in `/root/umbrella-backups`) |
| Restore a backup | `bash restore-data.sh /root/umbrella-backups/<file>.tgz` |
| Restart the app | `docker compose -f docker-compose.shared.yml restart umbrella` |

## If something goes wrong

| Problem | Fix |
|---|---|
| Red ✗ in GitHub Actions | Click it, open the failed step, read the last lines of the error |
| `denied` / `unauthorized` when downloading | Run `docker login ghcr.io -u YOUR-GITHUB-NAME` again with the token (needs `read:packages`) |
| `git clone` asks for a password | Use the **token**, not your GitHub password |
| Site doesn't open | `ping app.yourschool.in` must show `187.127.146.177`. Wait for DNS, then open it again |
| AI Writer doesn't write | Check `GEMINI_API_KEY` in `deploy/.env`, then `bash deploy/update.sh`. Log: look for `[ai] gemini` lines |
| Your other sites stopped working | The setup puts the original Caddyfile back automatically on errors. Manual undo: see "Undo" in DEPLOY.md |
