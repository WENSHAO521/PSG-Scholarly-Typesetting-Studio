# Deployment to Cloudflare Pages

The app is a static site. It has no Functions, no bindings and no environment variables.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | from the environment variable `NODE_VERSION`, for example `24` |

[wrangler.jsonc](../wrangler.jsonc) records the project name and output directory. [public/_headers](../public/_headers) becomes part of the build and sets the response headers.

## How it is set up

A Cloudflare Pages project is connected to this repository with the settings above.

- **Every merge to `main` deploys to production.**
- Every pull request gets preview addresses, which anyone who knows them can open. Limit or disable previews in the project settings if that is not wanted.

To set it up again elsewhere, create a *Pages* project, not a Worker: a Worker build of this repository fails, because `wrangler.jsonc` is written for Pages. Afterwards check that the site's response carries the `Content-Security-Policy` header.

## Checking a build locally

```sh
npm run build
npx wrangler pages dev
```

## Limits

Pages accepts up to 20,000 files of at most 25 MiB each. A build has about 2,400 files, nearly all of them font slices, and 118 MB in total. The largest is the typesetting engine with 23.9 MB (about 9 MB on the way to the visitor, compressed); keep it below the limit when it is rebuilt. Browsers keep it after the first visit. A visitor downloads only the fonts and slices the article needs.

## The content security policy

`default-src 'none'` with exceptions for the site's own scripts, styles, fonts and connections, and `blob:` images for logos. Scripts also need `'wasm-unsafe-eval'`, which lets the browser compile the typesetting engine from this site's own file and permits nothing else: `eval` stays forbidden. It is the technical side of the privacy promise: even a faulty dependency could not send an article to another server. A feature that needs another origin must change the policy and [README.md](../README.md) together.
