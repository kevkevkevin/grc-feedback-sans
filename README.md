# SANS · GRC & BCM campaign feedback

A bilingual English/Arabic feedback app using HTML, CSS and vanilla JavaScript, with a small Node.js server. Your supplied campaign background is included locally. No fonts or frontend scripts need an external CDN. The official Vercel Blob SDK provides persistent private JSON storage when deployed on Vercel.

## Run

Install Node.js 22, then open a terminal in this folder and run:

```powershell
npm ci
npm start
```

Open **http://localhost:3000** for the survey and **http://localhost:3000/admin** for the dashboard. The default admin code is **GRC-ADMIN**.

To use an iPad on the same Wi-Fi, keep this computer and server running, then visit `http://YOUR-COMPUTER-LAN-IP:3000` in Safari. Allow Node.js through Windows Firewall on your private network if prompted. Use `ipconfig` to find the computer’s IPv4 address. The app listens on all network interfaces by default; set `HOST=127.0.0.1` to restrict it to this computer.

## Visitor experience

- Centered welcome screen with a “Share your feedback” button.
- English/Arabic switch with full Arabic right-to-left layout.
- Two required questions, each with five emoji ratings from very dissatisfied to very satisfied.
- One optional suggestions field, up to 2,000 characters.
- Back navigation preserves responses. Failed submissions preserve answers and can be retried.
- Thank-you screen returns to the welcome screen after 20 seconds for the next visitor.
- No participant names, email addresses or IP addresses are stored in feedback.

## Install on the home screen

The app is a Progressive Web App (PWA). It opens in its own app window when launched from a home-screen icon.

- **iPad/iPhone:** Open the live HTTPS site in Safari, tap **Share → Add to Home Screen → Add**. If shown, keep **Open as Web App** enabled. Launch it from the new **SANS Feedback** icon. If you added a bookmark before this update, remove that old shortcut and add it again.
- **Android:** Open the site in Chrome and choose **Install app** or **Add to Home screen** from the menu.
- **Desktop:** Use the browser's install option when available.

After its first successful online visit, the public survey and campaign background can load offline. Submitting feedback, signing in and viewing admin responses require an internet connection. Offline submissions display an error and preserve the current answers for retry; no success is shown until the server saves the response. The service worker never caches API responses or admin pages. Online visits fetch current resources so later design changes are picked up.

## Storage and admin

Responses are saved in **`data/feedback.json`**, outside the publicly served files. Keep this file backed up. Scores use **1 = very dissatisfied** through **5 = very satisfied**. Each record contains:

```json
{
  "id": "a UUID generated for this response",
  "language": "en",
  "overallExperience": 5,
  "activitiesEngagement": 4,
  "improvement": "Participant suggestions",
  "submittedAt": "an ISO timestamp in UTC"
}
```

The dashboard shows response counts, average scores, overall satisfaction, rating distributions and individual comments. Search, language/rating filters and pagination apply to the response table; summary cards and charts always show all responses. JSON and CSV exports include all responses. CSV includes a UTF-8 marker for Arabic text in Excel. The dashboard refreshes every 30 seconds while visible.

The admin code is validated on the server. Sessions use an HttpOnly, SameSite cookie and expire after eight hours. Restarting the local server signs admins out. Failed logins are limited to ten attempts per five minutes per network address. Local responses use serialized, atomic JSON file replacement and response IDs to prevent duplicate writes on retry. Existing invalid JSON causes startup to fail visibly rather than erasing data.

## Vercel deployment

Import this GitHub repository into Vercel. The included `vercel.json` deploys the `public` folder and routes API calls to a Node.js function.

1. Set the project environment variable `ADMIN_CODE` to the admin code you want to use (initial campaign code: `GRC-ADMIN`).
2. In the project's Storage tab, create and connect a **Private Vercel Blob** store to Production and Preview. The SDK uses the connection's `BLOB_STORE_ID` and Vercel's automatically issued OIDC credentials; a connected `BLOB_READ_WRITE_TOKEN` also works.
3. Deploy or redeploy after connecting storage or changing environment variables.

On Vercel, all responses are saved in the private blob **`grc-feedback/feedback.json`**. The JSON file is read without a CDN cache and updated with ETag conditional writes, so concurrent function instances cannot overwrite each other's submissions. Admin sessions and hashed login-limit identifiers are stored separately in **`grc-feedback/auth.json`**, so authentication and logout work across instances and redeployments. Cookies are Secure on Vercel. No storage credentials are sent to the browser. Export JSON or CSV from the admin panel to back up campaign responses.

### Configuration

Optional environment variables (PowerShell examples):

```powershell
$env:ADMIN_CODE = 'your-new-admin-code'
$env:PORT = '3000'
$env:HOST = '0.0.0.0'
$env:DATA_FILE = 'C:\path\to\persistent\feedback.json'
npm start
```

For a public deployment outside Vercel, use HTTPS and set `COOKIE_SECURE=true`. Local filesystem storage requires **one server instance** and persistent disk. Vercel automatically uses the cloud storage adapter above. A purely static host cannot run the JSON-writing API. Browser-only JavaScript cannot silently write a shared JSON file on a server.

## Verify

```powershell
npm test
```

Tests use isolated temporary data and a simulated cloud Blob service. They cover validation, persistence, concurrent writes across instances, duplicate retries, admin access, exports, logout, origin checks, cloud sessions and private-file access.
