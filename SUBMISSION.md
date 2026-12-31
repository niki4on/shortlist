# Devpost text (draft; numbers only from real runs)
Track: Fashion for Everyone (or Try-On Commerce, decide at submit).
Tagline: Try on 3 pieces, not the whole rail.
Inspiration: second-hand shops sell one-of-a-kind items, shoppers can't return easily, and every AI try-on costs credits.
What it does: shortlists the best N items for the shopper's occasion, colour mood and formality with a transparent score, then runs Clothsy try-ons only for those. Reuses results, never double-charges, labels every image as AI-generated.
How we built it: Node server (no dependencies) calling Clothsy POST /images, POST /tryons with idempotency keys, polling; vanilla JS front end; deterministic ranking with tests.
Challenges: keeping the key server-side, handling API errors gracefully, being honest about stubbed vs. real results.
Impact: in the recorded live run the shortlist spent 3 credits where trying all 6 demo items would cost 6, so half; a repeated view of a pick cost nothing. The saving grows with catalogue size.
Consent and data: adult confirmation, one-hour in-memory photos, AI-generated demo model and AI-generated garment images, AI label on results.
Built with: Clothsy AI Virtual Try-On API, Node.js, JavaScript.
Testing access: run locally with `node server.mjs` (preview mode needs no key); live demo shown in the video.
