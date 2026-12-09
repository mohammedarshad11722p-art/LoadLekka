# LoadLekka roadmap

LoadLekka serves a tractor load business in Karnataka. Drivers capture evidence in the field. The owner reviews loads and maintains the customer and operating ledgers.

## Architecture

- **Browser** — Mobile-first HTML, CSS and JavaScript. The driver experience is Kannada-first. The phone captures a photo, samples geolocation and stamps a JPEG on a canvas. The microphone records a short Kannada voice note. HTTPS enables browser device permissions.
- **Application** — Node.js 24 serves the interface and same-origin API. The API enforces owner and driver roles, validates assignments and protects media. A migration directory versions the schema.
- **Data** — Local SQLite on the Mac. Turso is the planned persistent SQLite service for hosting. Store private media in chunks alongside each load, saved atomically with the submission. Use an idempotency key for retries. Store INR as integer paise and use Asia/Kolkata business dates.
- **Speech** — Google Cloud Speech-to-Text V2 with Kannada (India) and a supported model and region. Start after the load commits. Keep the recording and support manual correction and retry. Google Cloud billing is optional for local use and requires approval before enabling. The free hosting target uses Render Free and the Turso free tier within their limits.
- **CI/CD** — GitHub Actions runs checks with Node.js 24. Render watches verified updates to main. The owner operates Git, GitHub and Render. For every change after the initial foundation commit, including documentation and small fixes, start a fresh branch from updated main. The owner pushes the branch, opens a pull request into main, reviews the diff and passing CI, and merges through GitHub.

## Folder structure

| Path | Purpose |
| --- | --- |
| `index.js` | Foundation entry point and health endpoint |
| `server.js`, `speech.js` | Business API and speech integration under development |
| `public/` | Role-specific web interface |
| `migrations/` | Database schema revisions |
| `test/` | Automated checks |
| `.github/workflows/` | CI configuration |
| `data/` | Ignored local databases |

## Phases

| Phase and task | Depends on | Status |
| --- | --- | --- |
| 1A. Verify project entry point, health endpoint, environment template, CI and documentation | Node.js 24+ | Completed |
| 1B. Initialize Git, verify ignore rules and commit the foundation | 1A and owner Terminal access | Completed |
| 1C. Create GitHub remote, push main, check CI and verify foundation HTTPS deploy | 1B and owner GitHub and Render accounts | Completed |
| 2A. Build responsive sign-in, driver and owner layouts, navigation and accessible controls | 1C | Completed |
| 3A. Build authentication, roles, tractors and driver assignments with persistent migrations | 2A and Turso | Completed |
| 3B. Implement photo, GPS fallback, Kannada audio, retry safety, recent loads and protected media | 3A | Completed |
| 4A. Implement owner filters, load review, editable details and review status | 3B | Completed |
| 4B. Implement agreed charges, receipts, overpayment, payouts, fuel and date-scoped totals | 4A | Completed |
| 5A. Integrate post-save speech processing, field suggestions, retry and manual review | 3B and 4A | Testing |
| 6A. Verify permission boundaries, concurrent retries, date arithmetic, failure handling and responsive UI | 4B and 5A | Pending |
| 6B. Verify physical Android Chrome over HTTPS and a redeploy with an existing record and media | 6A and owner device | Pending |
| 7A. Practice pulling, committing and pushing a small update and verify automatic redeploy | 6B | Pending |
| 7B. Verify final deployment, rollback procedure, docs and owner-created release tag | 7A | Pending |

Statuses are Pending, In Progress, Testing, Completed and Blocked. Each milestone closes only after its applicable checks, user-run commit and push, and deployed verification. Completion is the number of Completed tasks divided by the total task count.

## Phase 1A verification

- Syntax checks and the health handler test passed. The owner verified the expected JSON response on localhost and initialized the repository on main. The owner committed and pushed the foundation as 161283f. Render reported Live on the free instance with one test passing. The owner confirmed the public HTTPS health check at https://loadlekka.onrender.com/health.
- Early business API code is present outside the foundation entry point. Its dependencies and runtime are scheduled for Phase 3A.

## Acceptance checks

- On Android Chrome over HTTPS, a driver signs in, selects an assigned tractor where needed, captures a GPS and time stamped photo, records Kannada audio and receives server confirmation. Denied GPS shows Location unavailable. A failed upload retains the form and retry yields one record.
- The owner selects a tractor, filters the register, reviews the photo and audio, edits suggested details and marks the load reviewed. Speech failure leaves media playable and supports retry. Drivers cannot access other drivers' records or media or owner finance endpoints.
- A ₹2,000 charge and ₹500 receipt leave ₹1,500 outstanding. A second ₹1,500 receipt marks it Paid. Overpayments are identified independently. Payouts and fuel do not change the customer balance. Fuel is entered separately by tractor. Driver payouts are entered on individual loads.
- Charges and outstanding use load date. Receipts, payouts and fuel use transaction date. Reports use INR and Asia/Kolkata.
- The local project remains editable. The owner performs Git and deployment steps. Existing loads and private media survive a verified redeploy.

## Phase 3A verification

The owner verified local sign-in, driver account creation and tractor assignment on the Mac. The owner verified hosted sign-in and assignments after PR #2 deployed.

## Safari playback verification

Local Safari playback passed on the Mac after adding byte-range support. The owner confirmed the original hosted recording played in Safari after redeployment.

## Release verification

- The owner verified photo and location capture, voice-note playback, manual review and payment tracking on the live service.
- After a Render redeploy, the owner reopened the same load and confirmed its saved review, ₹1,500 outstanding balance, GPS-stamped photo and playable voice note.
- The release branch passed the syntax check and all five automated tests. Cloud transcription and translation remain disabled for this deployment.
