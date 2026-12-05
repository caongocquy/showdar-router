# 🏠 Localhost Deployment

Run Showdar Router on your local machine for development and personal use.

---

## 📦 Installation

Install Showdar Router globally via npm:

```bash
npm install -g showdar-router
```

**Requirements:**
- Node.js 22.23.3 or higher
- npm 9 or higher

---

## 🚀 Starting the Server

Start Showdar Router with a single command:

```bash
showdar-router
```

The dashboard will automatically open in your browser at `http://localhost:3000`

**Default Configuration:**
- **Dashboard**: `http://localhost:3000`
- **API Endpoint**: `http://localhost:21298/v1`
- **Data Directory**: `~/.showdar-router`

---

## 🔧 Configuration

### Custom Data Directory

Set a custom data directory using environment variable:

```bash
DATA_DIR=/path/to/data showdar-router
```

### Custom Port

The API port (21298) and dashboard port (3000) are configured in the application. To change them, you'll need to modify the source code or use environment variables if supported.

---

## 🛑 Stopping the Server

Press `Ctrl+C` in the terminal where Showdar Router is running.

```bash
# In the terminal running showdar-router
^C  # Press Ctrl+C
```

The server will gracefully shut down and save all data.

---

## 🔄 Restarting the Server

Simply run the start command again:

```bash
showdar-router
```

All your configurations, API keys, and combos are preserved in the data directory.

---

## 📊 Updating Showdar Router

Update to the latest version:

```bash
npm update -g showdar-router
```

Check your current version:

```bash
npm list -g showdar-router
```

---

## 🔍 Troubleshooting

### Port Already in Use

If port 21298 or 3000 is already in use:

```bash
# Find process using the port (macOS/Linux)
lsof -i :21298
lsof -i :3000

# Kill the process
kill -9 <PID>
```

### Permission Errors

If you encounter permission errors during installation:

```bash
# Use sudo (not recommended)
sudo npm install -g showdar-router

# Or fix npm permissions (recommended)
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
```

### Data Directory Issues

If the data directory is not accessible:

```bash
# Check permissions
ls -la ~/.showdar-router

# Fix permissions
chmod 755 ~/.showdar-router
```

---

## 📁 Data Directory Structure

```
~/.showdar-router/
├── db.json           # Main database (providers, combos, settings)
├── logs/             # Application logs
└── cache/            # Temporary cache files
```

**Backup Your Data:**

```bash
# Backup
cp -r ~/.showdar-router ~/.showdar-router.backup

# Restore
cp -r ~/.showdar-router.backup ~/.showdar-router
```

---

## 🔗 Next Steps

- [Connect Providers](/providers/subscription.md)
- [Create Combos](/features/combos.md)
- [Integrate with CLI Tools](/integration/cursor.md)
