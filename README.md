# Google Sheet CRM for Claude (demo)

A small remote MCP server that lets Claude search and add contacts in one Google Sheet.
All sample contacts are made up.

## What it can do
- `search_contacts`: up to 20 matches.
- `add_contact`: one new row per call, stored as plain text so a value can't become a formula.

There is no edit, delete or bulk tool, and the code only ever reads and appends.
This limit is enforced by this server. The Google account it uses can edit the shared sheet,
so keep its key private and share only that one sheet with it.

## Sign-in
Every request needs `Authorization: Bearer <token>`. Without a token of at least 32 characters
configured, the server rejects everything. Keys are stored as host secrets, never in the code.
Anyone holding the token can read and add contacts.

## Try it locally (no accounts needed)
    node local.mjs        # prints the URL and token, uses a fake sheet
    node --test test.mjs

## Set up with a real sheet (Cloudflare Workers)
1. In Google Cloud, enable the Google Sheets API, create a service account and download its JSON key
   to a folder outside this one.
2. Make a tab named `Contacts` with the headers Name, Email, Phone, Notes in A to D.
3. Share that sheet, as Editor, with the service account's email address.
4. Deploy, then add the three secrets:

       npx wrangler login
       npx wrangler deploy
       openssl rand -hex 32                 # your connector token, keep a copy
       npx wrangler secret put CONNECTOR_TOKEN
       npx wrangler secret put SHEET_ID     # the long id in the sheet's URL
       npx wrangler secret put GOOGLE_SERVICE_ACCOUNT < /path/to/key.json

5. In Claude: add a custom connector with the URL `https://<your-worker>/mcp`,
   sign-in method "API key", sent as "Authorization: Bearer".

To cut off access, set a new CONNECTOR_TOKEN.

## Tested so far
Automated tests, and a search and add from Claude Code against the fake sheet, run on Node.
Not yet tested: a real Google Sheet, Cloudflare hosting, or a claude.ai connector.
