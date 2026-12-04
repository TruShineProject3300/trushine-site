# GHL lead page attribution (idea 8)

Goal: every website form and chat lead in GoHighLevel (location 12dIxd020sAq9NLsw2A7)
shows the page it came from, and carries a tag for that page group.

## What GHL already records (checked 2026-11-29, read only)

- Native GHL form submissions (forms dPdE5irmCkay76sedBDl and 9WDMt3dYlSyiUfC7k2IN)
  store the parent page URL and a session source (Organic Search, Paid Search,
  Direct traffic, Referral) in the submission event data. The same values land on
  the contact as First Attribution and Latest Attribution (URL, session source,
  gclid and utm values from the page URL).
- The chat widget (submissions under cwf-12dIxd020sAq9NLsw2A7) records the page URL
  and session source the same way, with medium chat_widget.
- None of this is copied into a field or tag a workflow can act on. Custom fields
  page_id, lead_source and lead_channel exist but are empty on recent web leads.
- The two website forms have no hidden fields today, so the page_url, utm and
  assessment values that /assessment already puts on the form URL are dropped.

## Site change in this PR

`js/ts-tracking.js` (loaded on 1,914 pages) now appends these query keys to every
GHL form iframe, including forms mounted later such as the /assessment result form.
Existing keys on the src are never overwritten.

| Query key | Example |
|---|---|
| lead_page_path | /hood-cleaning-charlotte-nc |
| lead_page_url | https://trushineservice.com/hood-cleaning-charlotte-nc |
| lead_page_type | hood-cleaning, grease-trap, fire-suppression, deep-cleaning, uco, drain-jetting, other-service, city, service, industry, blog, assessment, home, other |
| lead_branch | atl-001 or car-001 |
| utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid | this visit |
| ft_utm_source ... ft_gclid, landing_page | stored first touch (90 days) |

No PII is added. Nothing changes until GHL hidden fields with matching query keys exist.

## GHL changes needed (for approval, not done)

1. Custom fields (Contact, Single line text): Lead Page Path, Lead Page URL,
   Lead Page Type, UTM Source, UTM Medium, UTM Campaign, UTM Term, UTM Content,
   GCLID, Landing Page.
2. In forms dPdE5irmCkay76sedBDl and 9WDMt3dYlSyiUfC7k2IN (and pGzNpfTaWFi6ikjEWDRq if
   still in use), add a Hidden field for each custom field above, with Query Key set
   to the key in the table. Save.
3. Workflow "Website lead: page tag", trigger Form Submitted, forms = the website forms.
   Actions: add tag `web-form`; Update field Lead Channel = web-form; If/Else on
   Lead Page Type adds one tag per value, for example `page-hood-cleaning`,
   `page-city`, `page-home`, `page-assessment`; Lead Source from utm_source or gclid
   (gclid present = google-ads, utm_source chatgpt.com = other-organic, else leave as is).
4. Chat leads: workflow trigger for the chat widget lead (Contact Created with source
   chat widget, or Customer Replied channel Live Chat). Add tag `web-chat`, Lead Channel
   = chat. The page is already in Latest Attribution URL. If the workflow builder can
   read attribution URL in If/Else, add the same page tags; if not, report chat by
   attribution URL in a Smart List.
5. Test: submit one internal test lead on a city page and one chat lead, confirm fields
   and tags, then delete or tag the test contacts `internal-test`.

## Custom HTML lead POSTs (second change)

Some pages submit leads with their own JavaScript instead of the GHL iframe: the
homepage and location scorecard, the two step quote forms, the UCO calculator, the
industry webhook forms, and a few chat fragments. These never get the iframe query
string, so `js/ts-tracking.js` now also adds the same keys to the body of those POSTs.

- `window.tsTrack.attribution()` returns the attribution keys as a plain object. Only keys
  with a value are included: lead_page_path, lead_page_url, lead_page_type, lead_branch,
  utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, ft_utm_source,
  ft_utm_medium, ft_utm_campaign, ft_utm_term, ft_utm_content, ft_gclid, landing_page.
- A small wrapper around `window.fetch` adds them to POSTs to
  `https://api.leadconnectorhq.com/widget/form/<id>` for the three website form ids and to
  `https://services.leadconnectorhq.com/hooks/<id>/webhook-trigger/<id>`.
  FormData and URLSearchParams bodies get the keys appended. A JSON body gets them merged in.
  Keys already in the body are never overwritten. Any other request, and any error in the
  wrapper, goes to the original fetch unchanged. No handler on any page was edited.
- Not covered: the chat proxy `/api/ghl-lead` (server side contact create, a separate
  change in `api/ghl-lead.js`) and `shine-widget.html`, which does not load this script.

How GHL reads these keys is not confirmed. A real GHL form submission stores custom
fields under the custom field id, not the unique key, and hidden fields prefill from the
query key. Direct POSTs to the widget URL and the webhook trigger may ignore unknown keys.
Check with one internal test lead per path after the custom fields exist. Webhook posts
also need the workflow's Create or Update Contact action to map each key to its field.
