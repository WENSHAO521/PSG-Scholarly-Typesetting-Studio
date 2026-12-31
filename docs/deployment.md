# Deployment to Cloudflare Pages

The app is a static site. It has no Functions, no bindings and no environment variables.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | from the environment variable `NODE_VERSION`, for example `24` |

[wrangler.jsonc](../wrangler.jsonc) records the project name and output directory. [public/_headers](../public/_headers) becomes part of the build and sets the response headers.

## Setting it up

This has not been done yet; it needs the owner of the Cloudflare account.

1. In Cloudflare, create a Pages project from this GitHub repository with the settings above. Production branch: `main`.
2. Decide whether pull requests should get public preview addresses, and limit or disable them if not.
3. After the first deployment, open the site and check that the response carries the `Content-Security-Policy` header.

From then on **every merge to `main` deploys to production.**

## Checking a build locally

```sh
npm run build
npx wrangler pages dev
```

## Limits

Pages accepts up to 20,000 files of at most 25 MiB each. A build has about 1,800 files, nearly all of them font slices, and 45 MB in total. A visitor downloads only the slices the text needs.

## The content security policy

`default-src 'none'` with exceptions for the site's own scripts, styles, fonts and connections, and `blob:` images for logos. It is the technical side of the privacy promise: even a faulty dependency could not send an article to another server. A feature that needs another origin must change the policy and [README.md](../README.md) together.
