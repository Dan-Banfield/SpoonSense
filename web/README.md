# SpoonSense for the web

Pick a Wetherspoon pub to compare meals by calories per pound or euro and drinks by UK alcohol units per pound or euro. Select any serving to check the price and calculation.

## Run locally

Use Node.js 24.5 or later. From the repository root, run

```sh
cd web
npm start
```

Open [localhost:3000](http://localhost:3000). The app uses built-in Node modules and needs no install or build step. Set `HOST` or `PORT` to change the default listener (`0.0.0.0:3000`).

The Node server serves the browser files and loads live menus from Wetherspoon Order and Pay. Deploy the whole `web` directory with Node and HTTPS. Browsers require HTTPS or localhost for nearby search. Coordinates stay in the browser, which also remembers the last pub in local storage.

## Check the rankings

Run these commands from `web/`.

- `npm test` runs offline checks using the sample from [the Swift tests](../Tests/main.swift). Keep the repository layout intact for this command.
- `npm run live` loads The Sugar Loaf and checks that both rankings have results and all menus loaded. This needs internet access.

The browser uses the original mascot and app icon. On devices without a rounded system font it uses [Nunito](public/Nunito-LICENSE.txt).

## Cloudflare Pages

Connect the GitHub repository to Pages. Set the root directory to `web`, framework to None, build command to `exit 0` and output directory to `public`. Pages bundles the sibling `functions` directory automatically. Use Git integration or Wrangler because dashboard drag-and-drop skips Functions.

After deployment, test pub search and both rankings at your project’s `pages.dev` address. If you want a custom address, open **Custom domains**, add a subdomain you control (for example, `spoons.example.com`), and follow Cloudflare’s DNS instructions.

Only /api/* invokes Functions. Monitor CPU time and errors in Cloudflare, especially on cold starts and large menus. The [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/) apply. Live results depend on Wetherspoon's ordering service and its public client configuration.

## Cloudflare Workers

For Workers Builds, use the production branch `main`, root directory `web`, no build command and deploy command `npx wrangler deploy`. The configuration in this directory bundles the API handler with the static files. Uploading only `public` leaves /api/pubs unavailable. Check that /api/pubs returns JSON after deploying.
