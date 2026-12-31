# Shortlist

Budget-aware virtual try-on for second-hand shops, made for HackTheFashion Global '26 with the Clothsy AI Virtual Try-On API.

**Problem.** In a second-hand shop every item is one of a kind, so shoppers want to see pieces on themselves before buying. Each AI try-on costs the shop a credit, and a shopper who tries all items on a whole rail burns one credit per item for one purchase.

**Idea.** Ask three quick questions (occasion, colour mood, formality), rank the whole catalogue (6 items in the demo) with a transparent score, and spend try-on credits only on the best N items (default 3). Every pick shows why it was chosen. A try-on of the same person and item is never charged twice.

## Run it

```bash
node server.mjs                      # preview mode, no key, no credits, placeholder images
CLOTHSY_API_KEY=clothsy_live_... node server.mjs   # live mode
node test.mjs                        # ranking tests
```
Needs Node 18+, no dependencies. Open http://localhost:8787. The key is read from the environment on the server only and never reaches the browser.

## How it uses Clothsy AI
`POST /images` (person and garment uploads, free), `POST /tryons` with an `Idempotency-Key` derived from person+garment, then polling `GET /tryons/{id}`. Retries on 429/500/502/503 honour `Retry-After`. Clothsy error codes (`INSUFFICIENT_CREDITS`, `PERSON_PHOTO_REJECTED`, `GARMENT_REJECTED`, ...) are turned into messages the shopper can act on.

## Consent and data
- Photos: the shopper confirms they are an adult, the only person in the photo, and agrees to the upload. Photos live in server memory for one hour and are never written to disk or logged.
- The built-in model and all demo garments are AI-generated. No real person's photo is used in the demo.
- Every result is labelled "AI-generated try-on".
- Clothsy AI keeps photos and results for 90 days under its own terms (shown in its Playground).

## Files
`server.mjs` API and static server · `lib/shortlist.mjs` ranking · `public/` UI and catalog · `public/model` and `public/garments` hold AI-generated demo images (made with ChatGPT image generation, labelled as AI-generated).

## Limits in live mode
Set on the server only: `CLOTHSY_API_KEY` (never in code or the page), `TRYON_LIMIT_PER_VISITOR` (default 2 per day), `TRYON_LIMIT_PER_DAY` (default 6 for everyone, UTC). Without the key the app runs in labelled STUB mode and uses no credits.

## Results from a real run (31 Dec 2026)
Live mode, built-in AI-generated model, query "work / neutral / formality 5 / budget 3" on the 6-item demo catalogue. Picks: black blazer (score 100), green knee-length dress (37), navy crew-neck sweater (21). Three real Clothsy try-ons were made: 3 credits spent, where trying every item would cost 6 (half). Opening a pick again was served from the session cache with no credit. One extra probe try-on before the run used 1 more credit, so 4 of the account's 20 free credits were used in total. Screenshot: `docs/live-run.png`. First probe result: `docs/probe-blazer.jpg`.
The savings figure depends on the catalogue size; with 6 items it is at most half, and grows with larger catalogues.

## When the live budget is used up
The app checks the shared Clothsy balance before every try-on. When live mode is off or used up, the built-in model shows the three real Clothsy results saved on 31 Dec 2026 (blazer, dress, sweater), labelled "Saved real Clothsy AI result", and no credit is used. Other items show a labelled placeholder.
