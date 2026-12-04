# Lead submit flow (custom HTML forms)

Why this exists: the homepage and city scorecard, the request forms, the UCO
calculator and the industry forms posted to GoHighLevel in ways that never
created a contact (a no-cors POST to a widget URL that expects a different
field set, and a webhook URL that does not exist), and they showed the success
screen no matter what came back. A live test of the scorecard and of the
Ashland form on 2026-12-03 created no contact and no form submission in GHL.

## What happens now

1. `js/ts-tracking.js` replaces the inline `scSubmit`, `submitForm` and
   `ucoSubmit` handlers at load. The pages are not edited. A handler is only
   replaced when the page has the elements it needs.
2. Each replacement posts JSON to `/api/ghl-lead` on this site, with the
   visitor's fields plus the 17 attribution keys from
   `window.tsTrack.attribution()`.
3. `api/ghl-lead.js` creates the contact in the Norcross sub-account
   (`locationId` 12dIxd020sAq9NLsw2A7, override with `GHL_LOCATION_ID`), adds
   tags, writes any attribution custom fields that exist, and saves the
   service, locations, message, score, page and attribution as a contact note.
4. The success screen shows only when the response is HTTP 2xx with
   `success: true`. On any other result (4xx, 5xx, bad JSON, network error,
   15 second timeout) the form stays as it was, entries are kept, the button is
   re-enabled and a message shows the branch phone number (678-751-8871 for
   GA, AL, TN; 704-970-7290 for NC, SC, VA; the page branch decides when the
   form has no state).
5. The Shine chat (`captureLead`, about 100 pages) already posts to
   `/api/ghl-lead`. Its body now also carries the attribution keys and
   `lead_type: chat`. Its on-screen behavior is unchanged.

## Request body of /api/ghl-lead

`lead_type` (scorecard, quote, uco, industry, chat), `name` or `first_name` and
`last_name`, `email`, `phone`, `organization`, `address`, `city`, `state`,
`service_needed`, `industry`, `locations`, `states`, `notes` (or `message`),
`source`, `page_url`, and the 17 attribution keys. Anything else is ignored.
An email or a phone number is required.

## Tags set on the contact

`website-lead`, `web-<lead_type>`, the branch (`atl-001` or `car-001`, from the
page branch or the lead's state), `shine-lead` for chat, and `internal-test`
when the email starts with `website-test` or the business name starts with TEST.

## Attribution custom fields

Create the 17 contact custom fields in GHL as described in the lead source
setup guide, with field keys `contact.<key>` (for example
`contact.lead_page_path`). The function looks them up by field key and fills
the ones that exist. Fields that do not exist are skipped, and the same values
are always in the contact note.

## Environment

`GHL_API_KEY` (required, already set in Vercel). `GHL_LOCATION_ID` and
`GHL_API_VERSION` are optional. The token needs permission to write contacts,
and to read custom fields for the attribution mapping (that read is optional).

## Not covered

`shine-widget.html` posts to a GHL widget form URL and does not load
`ts-tracking.js`. Pages that embed a GHL form iframe are unchanged (they use
the iframe attribution already in place).
