# Shopify consignment listing

Mark a piece "Ready for Web" and it is checked, listed in the shop and given draft social posts.

**[Try the live demo](https://consignment-demo.steven-cc4.workers.dev)** (a two-minute narrated video is at the top of the page)

[![The demo's main screen](screenshots/desktop.png)](https://consignment-demo.steven-cc4.workers.dev)

## The problem

One dresser gets typed up three times: for the stock list, for the online shop and for the social posts.

## What it does

- One status change checks the details, writes the listing and puts the link back in the stock list
- Holds back a piece with a missing size or price, and says why
- Keeps a retry list when the shop is down, and never lists a piece twice
- Takes a piece off sale when it is marked sold
- Drafts Facebook and Instagram posts, and makes an Etsy-ready file

## What is real and what is simulated

The business is made up. Each visitor gets a private copy of the data, erased after about a day.

| Part | State |
|---|---|
| Checks, listing text, retry list, sold, downloads | Real |
| Shop | Simulated in the public demo. The Shopify connection has been tested on a real Shopify test store: list, list again and mark sold |
| Stock list | An Airtable-style table. Not connected to Airtable |
| Facebook and Instagram | Simulated. Posts are drafted, never sent |
| Etsy | Not connected. Download only |

## How it is built

- `src/engine.js`: the statuses and the retry list
- `src/shopify.js`: the Shopify Admin API connection. A fixed handle per piece means a retry updates it instead of adding a copy
- `src/limits.js` and `src/reset.js`: limits and a nightly reset, for when a public page is connected to a real store

### Connecting a Shopify store

Create an app in the Shopify Dev Dashboard with the scopes `write_products,read_publications,write_publications`, install it on your store, then set `SHOPIFY_SHOP`, `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` as environment variables (or Cloudflare Worker secrets). With both the ID and secret set, the demo changes that store for real. Keep the secret out of files.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm start
```

Then open http://localhost:4380.

## Test it

The browser tests use Microsoft Edge. Stop the running copy first.

```
npm test
```

## More

[See my other demos](https://stevenjirjisportfolio-d30rdy6d3p.live-website.com/) or [find me on Upwork](https://www.upwork.com/freelancers/~01fefd062f114e8558).
