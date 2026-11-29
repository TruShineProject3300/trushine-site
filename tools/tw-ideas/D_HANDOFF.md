# Idea 9 cleanup: handoff for a cloud agent

Branch: `tw/ideas-d-cleanup` (created from main @ 910e3cd). It only adds `tools/tw-ideas/`. Draft PR only. Do not merge or deploy.

## Step 1: reproduce the scripted cleanup
From the repo root, on this branch, with a clean tree:

    python3 tools/tw-ideas/apply_d.py

Python 3 standard library only; no installs needed. The script edits tracked `*.html` files in place. Expected result:
- the script prints `touched 822`, `json broken []`, `digest a082c9d8e4f9c50784aa60ad4fc121919d6bb8f5a88eb073ca8c8820c529589f` and `REPRODUCED OK`, and exits 0
- `git diff --shortstat -- . ':!tools'` gives `822 files changed, 1240 insertions(+), 1556 deletions(-)`
- rule counts: zero-hero 537, zero-trust 52, zero-sentence 2, zero-stat1 70, zero-stat2 35, zero-stat3 70, price-faq-hood 20, price-city-a 34, price-city-b 20, price-city-c 34, price-repair 20, price-fire 12, price-deep 2, price-range-sentence 104, chat-welcome 101, chat-qa-pest 101, chat-svc-pest 101, chat-svc-pj 103, chat-pest-guard 101, schema-rating 7, schema-pricerange-a 73, schema-pricerange-b 43

Run it once only. A second run changes nothing and prints MISMATCH. If you get MISMATCH on the first run, check that the branch base is 910e3cd and that the tree was clean.

## Step 2: hand edits the script does not cover
Remove our service prices. In their place, say pricing depends on the system and link a free assessment at /assessment for a written quote. Keep fine and violation amounts, since those are not our prices. Keep JSON-LD valid.
- `hood-cleaning.html` and `solutions/hood-cleaning.html`: the pt-row price table ($475, $600, $850, $1,100, +$125/story, +$150/fan), the travel fee note, the $165/hr card, and the "How much does hood cleaning cost?" FAQ answer, both visible and in the FAQPage JSON-LD.
- `grease-trap.html` and `solutions/grease-trap.html`: trap-size price table and FAQ.
- `deep-cleaning.html` and `solutions/deep-cleaning.html`: price table and FAQ. Also drop the pressure washing add-on.
- `drain-jetting.html` and `solutions/drain-jetting.html`: price table and FAQ.
- `uco-management.html` and `solutions/uco-management.html`: rebate dollar figures and calculator. Remove the dollar figures and flag the calculator for Carlos.
- Internal revenue or client stats, checked one figure at a time: `full-week/blogs/blog2_field_report.html`, `full-week/blogs/blog3_two_inspectors.html`, `sep1-blog/standard-every-market-2026.html`, `trushine_newsletter_aug2026.html`, `trushine-content/blog/one-vendor-kitchen-compliance.html`.

Copy rules:
- no en or em dashes in new copy
- "NFPA 96 compliant", never "certified"
- no client names
- no pest control, janitorial or pressure washing
- no Florida
- fire suppression is "our licensed fire protection partner"
- CTAs go to /assessment
- no invented stats

## Step 3: verify, then open a draft PR
- Every `application/ld+json` block parses with JSON.parse.
- Every inline `<script>` without a src parses with `new Function(...)` in node.
- `grep -rn '\$[0-9]' --include=*.html .` shows only fines and penalties.
- Delete `tools/tw-ideas/` in the final commit, because the site is served from the repo root.
- Push and open a DRAFT PR to main titled "[Draft] Idea 9: remove prices, zero-incident claims, pest/pressure/janitorial from chat, fake ratings". No merge or deploy until Carlos approves.
