# Remote Files

Remote Files is a standalone React frontend and Rust API. It does not replace the repository's existing Vue compute-node portal.

## Features

- Browse folders under a configured root; switch between list and grid layouts, search, sort, and navigate breadcrumbs.
- Create text, Markdown, YAML, JSON, or PNG files from typed or pasted clipboard content.
- Upload one or more files with the picker or by dropping them into the file list.
- Copy an item's absolute path, download files, and persist Favorite folders.
- Require a bearer token for all filesystem operations and reject paths outside the configured root.

## Run on Ubuntu 22.04

Install Node.js 20+ and Rust (stable), then configure the API. Choose a long random token and a root folder the service account is allowed to manage:

```bash
cd file-manager/backend
export FILE_MANAGER_ROOT="$HOME"
export FILE_MANAGER_TOKEN="$(openssl rand -hex 32)"
printf 'Remote Files token: %s\n' "$FILE_MANAGER_TOKEN"
# The API binds to 127.0.0.1:8080 by default.
cargo run --release
```

In another terminal:

```bash
cd file-manager/frontend
npm install
npm run dev -- --host 127.0.0.1
```

Open the Vite URL and enter the token printed by the server setup command. For remote development, tunnel the Vite port with `ssh -L 5173:127.0.0.1:5173 user@your-ubuntu-host` and open `http://127.0.0.1:5173`. The token stays in the current browser tab's session storage. `FILE_MANAGER_DATA_DIR` can select another directory for persisted Favorites. For production, build the frontend with `npm run build` and serve `frontend/dist` behind a TLS-enabled reverse proxy that forwards `/api` to the Rust service. Set `FILE_MANAGER_BIND` as needed for that deployment.

The API defaults to `127.0.0.1:8080`; access it remotely through an SSH tunnel or VPN, or put it behind an authenticated TLS reverse proxy. Do not expose the API or Vite development server directly to the public internet. The token is an application-level bearer secret, not a substitute for HTTPS. The file root is the only area visible to the API; symlinks are omitted from listings and resolved paths are checked against the canonical root. Upload and clipboard-created files are limited to 100 MiB.
