# Minesh · Graphic Designer

A six-view React portfolio built in JavaScript and JSX with Vite. The included Express server handles sign-in, content changes, file uploads and the contact inbox.

## Run locally

Install Node.js 22.12 or later. From the project directory, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The default is http://127.0.0.1:5173/ and Vite selects another port if needed. Keep the terminal open. The development server proxies API and upload requests to port 3001.

## Sign in and customise

1. Open the Admin link on Contact, or append `#/admin` to the site URL.
2. Enter **Minesh** as the username. On first run, the server creates a unique password in `data/initial-password.txt`. An extracted copy of the project gets its own password.
3. Use **Security** to change the password to at least 12 characters. This removes the temporary password file. Sessions expire after 12 hours or when the server restarts.
4. Use **Profile & contact** to replace the generated portrait, review the sample biography and skills, and add your email and HTTPS social links. Empty contact fields are hidden. You can upload a PDF CV or let the site generate a single-page CV from the published profile and selected projects.
5. In **Projects** and **Services**, replace the three sample projects and edit the service descriptions. The first project category appears in its case study title. All project categories become filters. Use the arrows to reorder items and save your edits.
6. Check **Inbox** for contact enquiries. The form saves each message on the server. **Reply** opens your default email application. The server does not send email notifications.

The image upload formats are PNG, JPEG, WebP and GIF. Each image or PDF can be up to 8 MB. MP4 and WebM videos can be up to 500 MB. Uploaded files are publicly accessible through their generated URLs. Only upload files you intend to share.

## Build and test

```sh
npm test
npm run build
npm start
```

Stop the development server before running `npm start` on the same port. Open http://127.0.0.1:3001/ for the built site. Tests use temporary directories.

## Hosting and storage

Use one Node server with persistent storage for admin edits, uploaded files and messages. Run the build command and start the Express server from the project directory. Keep `src/portfolio.json` available as the initial content until the first edit. The `dist` folder alone can only display the default portfolio.

- `HOST` and `PORT` default to `127.0.0.1` and `3001`. For a public site, put the production server behind HTTPS and preserve the incoming Host header when proxying.
- `DATA_DIR` defaults to `data/`. Keep this directory private, outside the public web root. Back it up to retain `portfolio.json`, `messages.json`, `admin.json` and `uploads/`.
- Set `ADMIN_PASSWORD` in the server environment before first launch to supply your own initial password. An existing account keeps its current password across restarts.
- The admin dashboard and CV generator load on demand. The site serves its fonts and artwork locally.
