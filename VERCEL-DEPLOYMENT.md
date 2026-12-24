# Deploy to Vercel

## Free setup with automatic environment sync

Vercel Hobby includes environment variables. The helper imports the production settings from your private `server/.env` file in one command.

```sh
npx vercel@latest login
npx vercel@latest link
npm run vercel:env
```

Choose your own Vercel project when linking. For an intentional replacement of existing production values, use `npm run vercel:env -- --force`. The helper requires Vercel CLI 69 or later and sends values through stdin. It does not commit secrets or upload the local file. After syncing, deploy with `npx vercel@latest --prod` or push to the linked Git production branch.

Vercel Hobby has usage limits. Static outbound IPs require a paid plan. To use Atlas with dynamic Vercel IPs on Hobby, configure Atlas Network Access for `0.0.0.0/0` and use a strong, database-scoped user. This exposes the database network endpoint to all IPv4 addresses. Review your Atlas and R2 usage limits as well.

## Before pushing to Git

Keep `server/.env`, `data/`, `.local/`, `node_modules/` and `dist/` out of Git. The root `.gitignore` covers these. Check `git status` and `git ls-files server/.env` before pushing. If the file was tracked, run `git rm --cached server/.env` and rotate exposed credentials. Rotate the cloud keys previously shared in chat before deployment.

## Import the repository

1. Push the project root to GitHub or another supported Git provider.
2. In Vercel, import the repository. Select the project root containing `package.json` and `vercel.json`.
3. Choose Vite, with build command `npm run build` and output directory `dist`. Use Node.js 22 or a supported newer version.
4. Add the variables below in Settings → Environment Variables for Production. Use separate credentials for Preview if you enable it.
5. Deploy. Vercel supplies HTTPS and the public domain. The serverless API handles requests without a manually opened port.

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Atlas connection string |
| `MONGODB_DB` | Database name |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_BUCKET` | Bucket name |
| `R2_ACCESS_KEY_ID` | R2 S3 access key ID |
| `R2_SECRET_ACCESS_KEY` | R2 S3 secret access key |
| `ADMIN_USERNAME` | Initial admin username |
| `ADMIN_PASSWORD` | Strong initial admin password |

Keep secrets in Vercel environment variables. Never prefix them with `VITE_`. Existing Atlas admin records retain their credentials when environment variables change. Change them in Admin → Security.

## Atlas network access

Vercel's default outbound IP addresses are dynamic. Your home IP alone will not allow deployed functions to connect. For a basic deployment, Atlas Network Access can allow `0.0.0.0/0`, which permits connections from any IPv4 address. Use a strong, database-scoped user and TLS. For tighter access, use Vercel Static IPs on an eligible plan and allowlist the assigned egress addresses in Atlas.

## R2 browser uploads

In the R2 bucket CORS settings, allow the exact Vercel site origin and any custom domain. Use a policy like this after replacing the origin:

```json
[
  {
    "AllowedOrigins": ["https://your-project.vercel.app"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "If-None-Match"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

The bucket can remain private. Authenticated admins obtain short-lived signed upload URLs, upload directly to R2, and publish validated media references to Atlas. Public media requests redirect to short-lived signed R2 URLs, which supports video seeking. Configure CORS for each preview origin that needs uploads.

## Verify

- Open the deployed site and `/#/admin`.
- Check `/api/health` and the public galleries.
- Upload an image and a video with a thumbnail, save, then reload.
- If startup fails, check Vercel function logs, Atlas network access and database permissions, and R2 bucket permissions.
- If uploads fail in the browser, check R2 CORS and the site origin.

For local development use `npm run dev`. To use cloud storage locally use `npm run dev:cloud` with a private `server/.env`.
