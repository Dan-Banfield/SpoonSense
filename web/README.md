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
