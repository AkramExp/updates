# WhatsApp Football Reminder Bot

Sends WhatsApp messages (daily digest, 30-min pre-match reminders, final scores)
for 9 football competitions, all in IST, to your own "Message Yourself" chat.

## Prerequisites

- Node.js 20.18+ (the `start` script uses the built-in `--env-file-if-exists` flag)
- A free API-Football key from https://www.api-sports.io/ (dashboard → your key)
- A phone with WhatsApp (to link the session once)

## Setup

Provide your API key one of two ways:

**A `.env` file (recommended):** copy the template and fill in your key.

```bash
npm install
cp .env.example .env      # then edit .env and paste your key
npm start
```

**Or an environment variable:**

```bash
npm install
export API_FOOTBALL_KEY=your_key_here
npm start
```

`npm start` auto-loads `.env` if present (via Node's `--env-file-if-exists`),
and an exported variable also works — whichever you prefer. `.env` is
git-ignored, so your key is never committed.

On first run a QR code prints in the terminal. Open WhatsApp →
**Settings → Linked Devices → Link a Device** and scan it. The session is saved
under `.wwebjs_auth/`, so you only scan once.

## Run the tests

```bash
npm test
```

## Deploy on EC2 (Amazon Linux / Ubuntu)

1. **Launch** a `t2.micro`/`t3.micro` instance.
2. **Add swap** (headless Chrome needs the headroom on 1 GB RAM):
   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
3. **Install Node 18+ and Chrome dependencies** the puppeteer build needs:
   ```bash
   # Ubuntu
   sudo apt-get update
   sudo apt-get install -y nodejs npm \
     libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
     libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libasound2
   ```
4. **Clone and install**:
   ```bash
   git clone <your-repo-url> && cd whatsapp-football-bot
   npm install
   ```
5. **Set the key** and run once to link WhatsApp (scan the QR shown in your SSH terminal):
   ```bash
   export API_FOOTBALL_KEY=your_key_here
   npm start
   ```
   Once you see `WhatsApp client ready.`, stop with `Ctrl+C`.
6. **Run under pm2** so it survives reboots:
   ```bash
   sudo npm install -g pm2
   API_FOOTBALL_KEY=your_key_here pm2 start src/index.js --name football-bot
   pm2 save
   pm2 startup   # run the command it prints
   ```

## Logs & re-linking

```bash
pm2 logs football-bot
```

If you see a `disconnected` message, WhatsApp dropped the link. Restart and
re-scan: `pm2 restart football-bot` then `pm2 logs football-bot` to see the QR.

## Configuration

Edit `src/config.js` to change leagues, digest time, or reminder lead time.
