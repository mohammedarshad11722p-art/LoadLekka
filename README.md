# LoadLekka

LoadLekka is a mobile-first tractor load register for Karnataka. The foundation exposes a health check for verifying the web service locally and on the first HTTPS deployment. See [ROADMAP.md](ROADMAP.md) for the business milestones.

## Run the foundation locally

Use Node.js 24, the same major version as CI. The foundation has no third-party package dependencies.

```sh
cd /Users/arshad/Documents/ChatGPT/LoadLekka
node --version
npm run check
npm test
npm start
```

Open [http://localhost:3000/health](http://localhost:3000/health). Expect HTTP 200 and `{"ok":true,"service":"LoadLekka"}`. Press Control-C in the server terminal to stop it. If port 3000 is busy, run `PORT=3001 npm start` and open port 3001.

## Environment

The health endpoint needs no credentials. When the business API is enabled, copy `.env.example` to `.env` and replace the owner password placeholder with a unique password. Leave speech disabled until you choose to configure it. Keep credentials in `.env` locally or Render environment settings. Use the Render-provided port on the host.

## First Git and HTTPS deployment

Run each checkpoint in order and verify the output before continuing. The assistant guides the steps. The owner runs Git commands and changes GitHub and Render settings.

1. In Mac Terminal, enter the LoadLekka folder and run `git init -b main` followed by `git status --short --branch`. This creates the repository and lists files. Expect `## No commits yet on main`. The working tree may also contain early business API files. Keep the first commit scoped to the verified foundation.
2. Run `git add -- .env.example .github/workflows/ci.yml .gitignore CHANGELOG.md README.md ROADMAP.md index.js package.json test/health.test.js` and `git diff --cached --name-only`. Confirm the listed files match that set and exclude `.env`, data, and business work in progress. Run `git commit -m "chore: initialize LoadLekka foundation"`. Expect a commit hash and the staged files in the commit summary.
3. In GitHub, create an empty public repository named `LoadLekka` with no starter files. Copy its HTTPS remote URL. In Terminal run `git remote add origin <HTTPS-URL>` with the actual URL, then `git push -u origin main`. Confirm the commit on GitHub and a green check in **Actions**.
4. In Render, choose **New → Web Service**, connect the GitHub repository and select `main`. Select Node and the Free instance. Set the build command to `npm run check && npm test`, the start command to `npm start`, and the health check path to `/health`. Use Node 24 via the `NODE_VERSION` environment setting. Select **After CI Checks Pass** for auto-deploy if available. The build command also gates deployment on tests. The foundation needs no database or speech credentials.
5. Trigger the deployment and check **Events** and **Logs**. Open `https://<service>.onrender.com/health`. Expect the same success response as locally. Record the live URL and deployed commit hash before starting the next phase.

Render Free can sleep when idle. Business data and media will use Turso so they persist independently of Render's filesystem. The Turso free tier has quotas. Kannada speech is a separate, optional cloud service that can incur usage charges.

## Guided update and rollback

Once a baseline deploy is live, start the agreed small update with `git pull --ff-only origin main`. This brings in remote commits and stops if history diverged. For every change, create a fresh branch from updated main, make the planned edits, run checks, stage and commit the changes, and push the branch. Open a GitHub pull request targeting main, review the diff and CI results, then merge the passing pull request on GitHub. Confirm GitHub Actions turns green and Render deploys the new commit. Check the live health endpoint, and once business features are deployed, reopen a load and play its media to verify persistence.

For an unsuccessful deployment, check Render logs and keep the last working deploy serving where possible. For a live regression, select a known-good deploy from Render's deploy history and use the rollback option if available. Confirm the live commit and health endpoint. Then bring main back to a verified state with a reviewed revert or fix. Business migrations must remain compatible with the version being restored.

## Mobile UI milestone

Run `npm start` and open http://localhost:3000/ for Kannada sign-in and links to the driver and owner layout previews. Owner and driver accounts use the sign-in form on the home page.

## Accounts and tractors

Before starting the account-enabled app locally, copy the environment template with `cp -n .env.example .env`. Open `.env` in your editor and replace the owner password placeholder with a unique password of 12–256 characters. Run `npm start` and sign in as `owner`. The first start creates the owner. Subsequent starts use the stored account. Tests use their own temporary database.

Create a tractor and driver, then assign the tractor. Sign out and sign in as the driver to verify the assignment. Multiple assignments show a selector. Local records are stored under the ignored data directory.

Before merging the accounts PR, provision the planned free Turso database and configure TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, OWNER_USERNAME, OWNER_PASSWORD and COOKIE_SECURE=true in the Render service environment. Keep NODE_VERSION=24. The service requires remote persistence on Render. Verify owner sign-in, assignments and persistence after deployment.

## Driver load capture

Sign in as an assigned driver on localhost or HTTPS. Choose a tractor, select Add load and take a camera photo. Confirm the GPS and IST stamp, or retry location or continue with Location unavailable. Confirm the photo, record up to 45 seconds in Kannada, stop and play back the recording. Submit and wait for the saved load number. Keep the page open during upload retries. Recent loads include protected photos, recordings and capture and receipt times. On Android Chrome grant camera and microphone permission. Test denied GPS separately. Owners can also inspect the recent loads.

## Owner review

Sign in as owner, select a tractor and optional inclusive IST load dates, and apply the filters. Edit customer, material, quantity and summary below the recording. Select Mark reviewed and Save review. Blank details are allowed. Refresh to verify the saved review.

### Owner finances

Sign in as owner and open the load register. Under each load review, use **Load finances** to set its agreed charge, record a customer receipt or pay the driver for that load. Record fuel separately by tractor below the register. Load balances include all receipts. Register totals use the load date for charges and balances and the transaction date for receipts and expenses. Amounts are entered in INR and stored as integer paise.

### Kannada voice notes

With speech disabled, drivers can still save recordings and owners can play them and enter reviews manually. With the optional Google integration configured, a new submission starts processing after the load is saved. Refresh the owner register to see the Kannada transcript and English translation. Use a suggested field value to copy it into the review, edit it, then save. Use **Process voice note** on older recordings or failed attempts. A translation retry reuses the saved transcript.

Enabling the integration sends the recording to Google Cloud Speech-to-Text and the transcript to Cloud Translation. Both can incur usage charges. To opt in, configure both APIs for your project, grant the service account permission to recognize audio and translate text, store its credentials privately in GOOGLE_CREDENTIALS_JSON, and set SPEECH_PROVIDER to google. Verify the selected recognition region and model support Kannada and your recorded audio format. Leave SPEECH_PROVIDER disabled for local testing without cloud charges.

### Release checklist

1. Merge the release PR after its checks pass. Record the merge commit and wait for Render to show it as **Live**.
2. Check `/health`, sign in as owner and open the existing test load. Confirm its saved review, balance, photo and audio.
3. Tag the verified merge commit as `v1.0.0` and push the tag to GitHub.

For a rollback, record the failing commit and identify the last working commit in Render. If dashboard rollback is unavailable, deploy a reviewed revert through the normal PR workflow. Keep the existing Turso database and credentials connected. After restoring the application, check health and reopen an existing load to confirm its data and media are accessible.
