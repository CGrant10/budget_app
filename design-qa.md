# Blood Moon

final result: passed

**Reference.** The approved static Ghost Trio horror concept is the 853 × 1844 portrait in this conversation. The local render uses its graveyard artwork behind live budget information. The image generator could not separate the artwork, so CSS clips and masks the example UI from a WebP copy of the design. Recheck the mask if the source image changes. The app uses its regular month controls, spending calculations, and account labels, including the daily allowance.

**Visual check.** Compared the reference at 390 × 844 with `/workspace/setup-audit/bloodmoon/home.png` using synthetic checking data. The original Gengar theme remains selectable alongside Blood Moon. Four activity rows fit at 390 × 844. After the tablet test revealed an overlap, the balance area reserves space for the illustration. At 320, 360, 390, 430, 768 and 1200 pixels the month header now clears the balance. The other screenshots in the same directory include `private.png`, `previous.png`, `pending.png`, `weekly.png`, `ledger.png`, `picker.png` and `offline.png`. Separate app skins still control their own layouts.

**Verification.** All 19 Node suites passed. Chromium checks covered bank matching entry, history, amount privacy, switching themes without changing the stored checking data, pending purchases, over-limit meters, and an offline reload. No uncaught page errors were observed. Physical devices and Safari remain unverified. These checks ran locally before the v5.86.0 release.

# Jurassic III · Amber

final result: passed

**Reference and comparison.** The visual reference was the third generated dashboard in the final set in this conversation, the ivory Amber design. The supplied dinosaur screenshot was excluded. The approximately 900 × 1748 reference was compared visually at 400 × 777 CSS pixels with the rendered Home view at 1×. The reference was available in the conversation only, so there is no pixel diff. Screenshots from this run are in `/workspace/setup-audit/amber/`.

**Rendered evidence.** `home.png` shows the matched viewport. `s320.png`, `s360.png`, `s390.png`, `s768.png` and `s1200.png` cover widths from 320 to 1200 CSS pixels. `settings.png`, `previous.png`, `pending.png`, `weekly.png` and `ledger.png` cover the other states. The isolated Chromium profile used five synthetic purchases in December 2026 and a $4,916.00 balance. The spending labels and fills reflect the fixture's actual plan and transactions.

**Review.** The river sits below the live balance and above the interactive trend. The top edge of the scene stays clear of pending details. Shorter mobile spacing restored four visible activity rows at 390 × 844. The complete list remains scrollable on smaller screens. The river now aligns with the chart at tablet widths. The fossil replaces the default Home mascot, with personal photos and separate app skins retaining precedence. The teeth follow the rail width and blur with balance privacy.

**Checks.** All 19 Node test suites passed. Chromium checks covered switching between dark Gold and light Amber, unchanged stored account data, privacy, prior month and return, history, pending and over-limit states, service worker assets and an offline reload. No uncaught page errors or horizontal Home overflow were observed. Physical phones, Safari and the production site were outside this local check.

# Bank balance consistency and comparison — v5.80.1

**Result: passed.** Confirmed calculation bugs were reproduced with synthetic records; no personal bank or app amounts were provided, so the cause of the user's specific discrepancy remains unconfirmed.

- A numeric-string income (`"25.00"`) previously made a100 opening balance plus25 income minus20 expense become `"10025.00-20"` on Home while bank comparison returned105. Dated, cent-based reads now produce105 everywhere without rewriting stored records.
- Future income previously increased Accounts and net worth before it increased Home. Current account, debt, retirement and net-worth summaries now use transactions through today; Ledger's future timeline and all-time/monthly totals retain their intended scope. Net-worth caching advances at midnight.
- Compare balance separates Available and Current / posted. Home shows the pending breakdown; matching offers an alternate basis when it matches exactly, an expandable balance equation, similar/pending-posted copy hints and previous-adjustment counts. These are review hints, never automatic edits.
- A nonzero difference requires explicit inline adjustment consent. Amount/date/basis changes reset consent, Enter cannot bypass it, and consent is never restored from a draft. Review Ledger preserves the comparison draft. A subset match is labelled Save review and continues to state that unchecked entries affect the balance.
- No transactions, opening balances, pending statuses or plans change during comparison or exact matching. An explicit adjustment appends one excluded Ledger entry using existing atomic save/stale-storage protection. Opening-balance help explains the start of recorded history.

Evidence: `/workspace/setup-audit/bank-consistency-5801/`. `home-pending.png` and `bank-comparison.png` were visually inspected. Browser interactions verify numeric strings, future exclusion, basis suggestions, no-write comparisons, consent resets/Enter guard, draft return, explicit adjustment, pending clearing, duplicate hints and subset-review status. `layout-results.json` covers Home, Accounts and the scrollable comparison at320/390/1440px in Gengar/Bears/Light; consent and footer remain reachable, including200% text. No page exceptions.

All16 Node suites pass, including the new balance-consistency suite covering exact cents, bills, transfers, refunds, adjustments, large ledgers, invalid-data refusal, signed credits and non-mutating reads. Existing matching suites retain quota rollback, stale-data protection and account-isolation coverage. Fresh v5801 service-worker offline/reload checks pass for current balances, pending breakdown, alternate basis, exact matches, draft persistence and unretained consent. Syntax and whitespace checks pass.

---

# Theme-matched spending meters — v5.80.0

**final result: passed**

## Visual truth and comparison

- Approved compact shield Home: `/workspace/generated_images/exec-f8e94c03-8279-40e4-b6d4-e3be93b18c63.png`; selected forged crest detail: `/workspace/generated_images/exec-a7d25a73-1072-40b4-b90a-8bd85ea2db98.png`.
- Subsequent user direction is authoritative: each theme gets its own matching shape/material/idle treatment, rather than a recolored universal shield. All 28 entries are implemented in `docs/meters.js`; Auto follows system Dark/Light, and Custom themes allow explicit overrides.
- Implementation: `/workspace/setup-audit/theme-meters-5800/shield-target-home.png`, Gengar with both styles overridden to shield, same synthetic account state as the approved Home reference. Viewport390×844 CSS px, deviceScaleFactor1. Source852×1846 pixels normalized to390×844 in `source-normalized.png`; aspect difference is below0.2%.
- Actual combined comparisons: `comparison-final.png` (full view) and `comparison-focus-final.png` (same spending-region crop). The focused comparison checks frame readability, figure hierarchy and Spent/Allowed labels. `all-themes.png` shows actual loaded under-limit charts for every theme, rather than recolored mockups. `settings-final.png`, `weekly.png`, and representative `*-final.png` captures cover the remaining surfaces.

## Findings and fixes

1. **[P2, resolved] rail charts were too short.** Initial SVG aspect preservation squeezed horizontal data paths into a centered portion of the available width. Rails now use non-uniform viewport scaling, while perimeter charts retain their aspect. The final Bears capture and all-theme comparison show full-width field markings.
2. **[P2, resolved] transparent frame padding made shields too small.** Generated artwork had generous empty margins; bounds were normalized and the data viewport aligned to those bounds. The final compact shield is readable alongside the amount. Actual generated frame artwork is retained, with no image containing financial text. Data geometry is a semantic normalized progress chart, separate from artwork.
3. **[P2, resolved] Weekly badge occupied a separate vertical block.** The Weekly badge now sits beside the weekly amount, and the daily badge sits beside its supporting value. The existing history/setup controls stay reachable. Four Home activity rows remain visible at the normal390×844 view.
4. **No remaining actionable P0/P1/P2 findings.** Thin rim detail is intentionally restrained at compact sizes. The app keeps its existing typography and flat surfaces rather than reproducing the concept board’s oversized illustration treatment.

## Required fidelity surfaces

- **Fonts/typography:** existing theme font resolution and explicit font overrides are preserved. Figures stay outside compact badges, remain readable, and keep tabular numerals. Long settings labels and200% text reflow without page overflow.
- **Spacing/layout:** existing Home graph, account balance, native month control, activity list, bills and navigation retain their structure. Badges and rails use fixed slots; measured idle-frame samples keep x/y/width/height unchanged after page/disclosure entrance settles. Settings controls stay mounted while previews update and retain focus.
- **Colors/tokens:** chart fill uses the active accent and overage uses the active danger token plus written status. Individual designs include spectral, shell, field, diamond, shield, editor, terminal, stitched, metal and minimal treatments. Auto changes geometry as well as palette; no floral or cutesy styles are introduced.
- **Image quality:** four generated transparent frame assets are optimized to compact raster dimensions, about80KB total. Original generated files remain in the workspace. Filled paths and motion remain independently computed from money values, never baked into artwork. Existing app icons/mascots are reused.
- **Copy/content:** Today and This week keep the real Spent/Allowed/Over values. Settings calls previews examples, offers Match theme and independent overrides, and explains still/reduced motion. No new backend or bank integration is implied.

## Behavior and regression evidence

Evidence folder: `/workspace/setup-audit/theme-meters-5800/`.

- `layout-results.json`:111 theme/skin/width combinations (all28 themes, plus nine additional skin combinations, at320/390/1440px); all28 manual presets also fit320/390px. Four activity entries, accessible over-limit descriptions and unique normalized-path masks remain present.
- `interactions.json`: independent styles persist after reload; reset restores theme matching; previews update without replacing focused controls; Home and Weekly report the same amounts. The sampled53.33333% path mask stays fixed while only the highlight offset moves. Still mode, app/system reduced motion, offscreen pause, background pause, Auto light/dark shape changes, historical month views and200% text pass. Financial transactions, reserves and starting balance remain unchanged.
- `tools/test-spending-meters.cjs`: all28 mappings, independent overrides, invalid/prototype-safe settings, normalized percentages, displayed-cent boundaries, exact overage, empty/zero limits, escaped labels and frame availability pass. All14 pre-existing Node suites pass as well.
- Fresh `slawminyaw-v5800` offline cache contains the new runtime and all four images. Offline reload, automatic matching, independent overrides, saved still mode, frame decoding, Weekly parity and reset/theme changes pass, with unchanged finances.
- JavaScript syntax, whitespace and release/cache metadata checks pass. Browser runs report no page exceptions.

Headless Chromium supplies rendered evidence and real CSS-animation samples. Physical-device Safari and a full screen-reader audit remain outside this environment; no full accessibility certification is claimed.

## Implementation checklist

- [x] Theme-specific meter defaults, including Auto/Custom behavior.
- [x] Independent Daily/Weekly overrides, previews and reset in Settings → Look.
- [x] Generated frame artwork and accurate, accessible data paths.
- [x] Fixed geometry during optional idle motion; still/reduced/background/offscreen handling.
- [x] Home/Weekly parity, saved preferences, all-theme layouts and offline cache.
- [x] Compare source and implementation together and resolve actionable visual findings.

---

# Compact Home navigation, activity categories and reserve review — v5.79.4

Home’s month selector is a smaller pill with the native month input and full 44px previous/next targets. The current-month return remains available while browsing history, including at large text sizes. Recent activity adds the category beside the date in the same four rows; long names truncate visually and remain readable in the underlying text/title. A neutral notice appears only on the live dashboard when the existing plan-reserve comparison differs. Its short review dialog compares the plan’s reserve with tracked unpaid bills and links to Weekly. Opening/closing the notice never edits a financial record or reserve.

Evidence and scripts: `/workspace/setup-audit/dashboard-polish-5794/`. Fresh Gengar and Bears screenshots were inspected. Browser checks cover 111 theme/skin/width layouts, native month changes and arrows, historical months and return, category escaping and long names, 200% text, 44px arrow targets, reserve mismatch in both directions, matching/tracked reserves, modal focus return, Planner navigation and unchanged financial state. All 14 Node suites pass. A fresh v5.79.4 cache passes offline month browsing, category display, reserve review, exact overages, transaction edits and persistence after reload. Syntax and whitespace checks pass.

Progress-bar customization is being explored separately as three visual proposals. This release retains the existing bar style and motion preferences while the user chooses which new presets to implement.

---

# Dashboard spent, allowed and overage — v5.79.3

Home’s daily card previously hardcoded overage to zero and omitted its allowed amount from the spending comparison. It now compares today’s spending with the same live daily allowance displayed in Weekly. The main number changes to the exact overage when exceeded. Both daily and weekly cards show aligned Spent and Allowed rows and accessible progress descriptions. Displayed-cent rounding prevents contradictory equal amounts with an over-limit label. The daily calculation sheet explains spending, overage and the changing allowance. Existing allowance math, weekly target independence, financial records and historical dashboards are preserved.

Fresh screenshot review and suggestions: `/workspace/setup-audit/dashboard-limits-5793/audit.md`. Before/after Home, daily calculation and Bears captures use synthetic data. Browser results cover 111 theme/skin/width combinations, 200% text, progress semantics, visual privacy, daily/weekly status, zero available funds and historical month views. All 14 Node regression suites pass, including new tests for independent overages, exact/zero limits and displayed-cent boundaries. A fresh v5.79.3 service-worker cache passes offline Home overages, Ledger edits updating both comparisons and persistence after reload. JavaScript syntax and whitespace checks pass.

The daily number remains a live monthly allowance, rather than a frozen start-of-day target. No spending is subtracted from that allowance again. Physical-device and full screen-reader testing are outside this environment. Further month-control, activity-category and reserve-warning suggestions are documented for review, not implemented.

---

# Ledger page movement and account-row containment — v5.79.2

## Findings and fixes

The user confirmed that the whole Ledger page moved when switching its slider. Frame sampling reproduced an **8px vertical movement** in the main content, tab track and count badge, while the bottom navigation stayed still. Ledger view and filter handlers called full `render()`, replaying the page entrance animation. They now update the list and control state in place. The tab nodes, highlight, search field and disclosure panels survive the update. Pressing the tab no longer scales its label/badge independently of the highlight.

The account overview row still used an older press glitch: scale(1.025), sideways offsets and drop shadows. Its left edge moved from 18px to 13.675px while its scroll container clipped at 18px. The horizontal entrance stagger also moved rows through that boundary. The old press effect and artificial 260ms delay are removed; wallet rows fade without translation. A 4px list gutter contains the selected border and focus outline. Repeated taps cannot start duplicate account switches.

## Verification

Evidence: `/workspace/setup-audit/ledger-account-5792/` contains before-frame records, `checks.js`, `results.json` and after screenshots. Twelve normal-motion combinations cover Gengar, Bears, Light and Dark at 320, 390 and 1440px. Every sampled frame keeps Ledger track/badge/navigation vertical positions steady, preserves the same tab/search nodes, and contains actual account-row edges inside the list during entry, focus and tap.

Functional browser checks cover Bill payments/Transactions counts, Income filtering, clear filters, search focus, category, sort, all-account read-only rows, select mode, reduced motion and 200% text at 320px. All 14 Node regression suites pass. The broader 37-case normal-motion sweep covers all 28 themes plus Ledger/Quiet/Grid skins on Gengar, Bears and Light; first-frame styling, rapid reversals, page navigation and resize checks pass. A fresh v5.79.2 service-worker cache passes offline entry, edit, quick income and persistence checks. JavaScript syntax, whitespace and release metadata checks pass. Financial calculations and persisted history are preserved.

The account-row and Ledger-page checks specifically cover the effects missed by v5.79.1's navigation-highlight checks. Headless Chromium exercises real animation frames; physical phone rendering remains outside this environment.

---

# Soft Halo motion fixes — v5.79.1

final result: passed

## Reproduced regressions

- **P1: delayed selected-color change on page entry.** The incoming page used legacy control styling until slide cleanup initialized the shared highlight. The fix prepares controls synchronously before constructing the transition, with a theme-matched fallback for initially hidden controls.
- **P1: Ledger highlight jumps.** Screen-space measurements included press/zoom/slide transforms; transition wrappers also bypassed the normal page padding rules. CSS transitions and replacement-node animations competed, and quick reversals restarted from the last destination. The fix uses local layout offsets, consistent panel dimensions, one animation owner and the current visual position across redraws.
- **P1: account-opening highlight flies across the navigation.** Cold launch through the account chooser created a hidden indicator without an initial position. When navigation reappeared, it interpolated from its default corner. Initial, hidden and account-change placements now snap into the correct bounds before becoming visible; normal tab-to-tab gliding remains.
- **P1: rapid navigation restores the wrong page.** Canceling an interrupted slide after writing replacement markup could overwrite the new destination with the old cached page. Cancellation now occurs before capture/render. Outgoing copies are inert and hidden from assistive technology.

## Verification and evidence

Browser evidence and scripts are in `/workspace/setup-audit/halo-fix-5791/`. The baseline was commit `d241598`; first entry had no prepared Ledger thumb during the slide, and the cold navigation thumb visibly traveled from x=0 to its Home position. Post-fix frame records show an aligned, opaque highlight on the first visible frame.

- `motion-results.json`: **37 normal-motion entries**, covering all 28 themes plus Ledger/Quiet/Grid skins on Gengar, Bears and Light. Each entry samples actual animation frames. The highlight is prepared from the first frame, retains one background through the transition, and stays aligned to the selected control.
- Rapid Ledger reversals preserve the current animated position, use at most one animation, settle correctly and leave transactions unchanged. Rapid Add → Ledger → Weekly navigation displays the requested Weekly page. Resizing during page entry and selection preserves alignment. Reduced motion remains instant.
- `cold-after-results.json`: **nine cold-start account chooser combinations** across Bears/Gengar/Light and 320/390/1440 widths. The Home indicator is fully visible in place on its first frame, stays inside the viewport and does not run an entry animation. Account cash/history is not modified by highlighting.
- Quick-entry mode changes, Close focus, no automatic input focus and inert-state cleanup still pass.
- All **14 Node regression suites** pass, covering money calculations, accounts, backups, recurring entries, pending purchases, bills, bank matching and theme contrast.
- A fresh **v5.79.1 offline cache** passes shared selections, manual category entry, Ledger edits, Settings expansion, quick income entry, navigation and saved balance/transaction persistence after reload.
- JavaScript syntax, whitespace, version/changelog and service-worker cache metadata agree on v5.79.1.

These checks use headless Chromium with animations enabled; the prior static/reduced-motion layout sweep alone did not exercise these failures. Physical-phone motion remains a follow-up check. The approved design, palette and financial behavior are preserved.

## Implementation checklist

- [x] Initialize styles/geometry before the incoming page is painted.
- [x] Measure local layout and keep responsive styles inside transition panels.
- [x] Use one animation and preserve live position when replacing controls.
- [x] Snap initial/account-change navigation placement.
- [x] Cancel interrupted navigation before rendering its replacement.
- [x] Verify normal/reduced motion, cold account selection and offline behavior.

---

# App-wide Soft Halo — v5.79.0

final result: passed

## Scope and visual target

The selected Soft Halo Bills reference is now the shared design language across the application, as requested: Home, Ledger, Add Entry, Weekly, accounts, Settings, data tools, secondary pages and entry/bank sheets. The source is `/workspace/generated_images/exec-6199ff41-0885-4e97-afab-e245fd744506.png` (the third image in the latest same-page comparison). Other pages retain their existing layouts and extend its component treatment rather than inventing new workflows.

The shared presentation layer follows existing active/checked controls with a decorative moving selection, highlights the current navigation destination, styles primary actions and selected chips, and animates native disclosures, Settings groups and account editing. It does not write financial data. Indicator memory is bounded, detached resize targets are removed, and closed native controls keep their normal focus and event behavior. Reduced-motion preferences retain instant state changes.

## Evidence and comparison

- Source: 852 × 1846 pixels, normalized to 390 × 844 CSS pixels.
- Implementation: 390 × 844, deviceScaleFactor 1, Gengar, no skin, December 2, 2026 America/Chicago. The Bills reference-state capture opens Rent and selects List to match the source.
- Source and implementation are together in `/workspace/setup-audit/app-halo-5790/compare-bills-final.png`; the focused tab/disclosure/action comparison is `compare-controls-final.png` in the same directory.
- Browser implementation: `release-bills-reference.png`, `release-add.png`, `release-edit.png`, `release-settings-open-gengar.png`, `release-account-open-gengar.png`, and the `final-*` route/theme captures.
- Large-text evidence includes `release-zoom-quick-{gengar,bears,light}.png` and `open-{add,ledger,weekly}-zoom.png`. Settings/account reveal and keyboard viewport evidence is also retained in that directory.

Full and focused comparisons show the chosen rim, theme-derived gradient actions, compact rows and illuminated selected destination carried into the common components. Existing account/header assets and 44px interaction targets are preserved. The source’s smaller controls and stronger raster lighting are intentional differences, already recorded in the Bills comparison. No actionable P0/P1/P2 findings remain.

## Required fidelity surfaces

- **Fonts/typography:** existing theme fonts and explicit overrides are preserved, with a common heading/action hierarchy. Text and amounts remain aligned and readable; narrow and large-text selectors wrap or stack instead of clipping.
- **Spacing/layout:** Home retains its balance, seven-day graph, paired limits and four recent entries. Entry controls remain together; open editing/setup is grouped without turning ordinary rows into cards. A shared selection fits the actual control rectangle, including wrapped controls and customized navigation.
- **Colors/tokens:** all surfaces use the theme’s existing palette. Primary gradients reuse the contrast-tested monochromatic action endpoints; warning/destructive states retain their own colors. Selected surfaces, rims and glow are shared with the approved Bills direction.
- **Image quality/assets:** supplied mascots and existing Phosphor icons remain. New selection shapes and gradients are functional control styling requested by the user; no image/logo assets were replaced with approximations.
- **Copy/content:** financial labels, values, account names, validation and explanatory content retain their existing meaning. Decorative selection elements are aria-hidden and not focusable. No new integrations or security claims were added.

## Verification

- All 14 Node regression suites pass, including balances, bank matching, backups, recurring entries, bills, monthly pace, daily/weekly consistency and theme contrast.
- 2,343 browser layout states pass: all 28 themes × four skins × two phone widths × ten core screens/sheets, plus secondary screens, larger text and desktop states. No browser console errors were observed.
- Fresh release captures additionally verify expanded entry details, Ledger filters and Weekly setup at normal/200% text for Gengar, Bears and Light, and stacked quick-entry type choices at 200% text.
- Workflow checks pass: manual category and entry save; Ledger edit/Undo and search focus; Weekly history; data tools; bank modes; quick entry without autofocus; native disclosure and rapid reversal; moving navigation; selections animated across re-renders; normal/app/OS reduced motion; short-screen Save visibility.
- Settings/account expansion, closing and rapid reversal pass. The presentation observer becomes idle after updates. Simulated software-keyboard height keeps quick-entry Add visible; closing restores the page’s focus/inert state.
- Fresh v5.79.0 offline cache checks pass: shared selections, manual entry, Ledger editing, Settings expansion, quick income entry, navigation and transaction/balance persistence after reload.
- Positive confirmations use the shared gradient while destructive confirmations retain their warning fill. Syntax, whitespace, release version and cache metadata checks pass.

## Open questions and follow-up polish

None blocking. Motion was tested in headless Chromium; physical-device smoothness remains a follow-up check.

## Implementation checklist

- [x] Shared styling and selection behavior applied across the app.
- [x] All primary workflows and financial regressions checked.
- [x] Source/implementation full and focused visual comparisons reviewed.
- [x] Themes, skins, responsive/large text and offline checks completed.

---

# Soft Halo Bills — v5.78.0

final result: passed

## Comparison target and evidence

The selected target is **the third displayed image in the latest same-page Bills ideation set**, Soft Halo: `/workspace/generated_images/exec-6199ff41-0885-4e97-afab-e245fd744506.png`. This replaces the earlier three-page comparison. The production app is implemented in `docs/`; no separate prototype or new backend was created.

- Source pixels: 852 × 1846. Normalized to the requested 390 × 844 CSS viewport for comparison.
- Browser capture: 390 × 844, deviceScaleFactor 1, Gengar theme, no skin, December 2, 2026 in America/Chicago, List selected, Rent expanded. The fixed date preserves the mock’s Tomorrow state.
- Final implementation: `/workspace/setup-audit/halo-5780/final-reference-state.png`.
- Full comparison in one input: `/workspace/setup-audit/halo-5780/compare-final.png`, source left and browser render right.
- Focused tab/disclosure/action comparison in one input: `/workspace/setup-audit/halo-5780/compare-controls-final.png`.
- Theme, closed/calendar, large text, desktop, empty, customized navigation and long-name captures are in `/workspace/setup-audit/halo-5780/`.

## Findings and comparison history

1. First comparison found P2 layout drift: excessive header/summary spacing and oversized bill rows pushed content below its intended position. Add bill also showed an undefined icon token, and the existing generic button selector overrode the main action’s gradient.
2. Fixed the icon using the existing vendored Phosphor library, adjusted spacing/row density, and corrected action styling specificity. The final screenshot was recaptured and compared with the source in full and focused views. The soft rim, open bill, shared gradient selection, payment action and navigation treatment now follow the selected direction.
3. Theme review found muddy gradients when unrelated secondary palette colors were combined. Both gradient endpoints now derive from the theme’s action hue, with contrast-safe white labels. Bears uses orange, Light green, and Gengar violet. These changes were recaptured and all theme states checked again.

No actionable P0/P1/P2 findings remain. Intentional production constraints: the existing app header, theme fonts and supplied mascots remain; interactive controls retain at least 44px height, giving the open row and list slightly more height than the image’s smaller controls. Glow is restrained, and secondary actions stay legible rather than reproducing every raster lighting detail. The open row defaults to closed for compact everyday use; the comparison capture explicitly opens Rent.

## Required fidelity surfaces

- **Fonts/typography:** the source’s rounded sans hierarchy is carried through the app’s existing Outfit/theme preference. Bills heading, smaller meta text and aligned tabular amounts retain clear hierarchy. Bears/System and user font overrides remain supported. Large text stacks facts and actions without horizontal overflow.
- **Spacing/layout:** same section order, month navigation, three totals, List/Calendar control, expanded Rent facts/actions, compact remaining bills and bottom navigation. Existing 44px targets are preserved. The expanded row is 172px and ordinary rows about 59px in the reference fixture.
- **Colors/tokens:** fills, rims and glow follow the active theme. Gradient action endpoints preserve at least 5:1 and 6.8:1 white-label contrast; existing theme ink tokens are used for due badges. Light skins retain dark foregrounds and subtle tinted surfaces.
- **Image quality/assets:** existing real Gengar/team/dog assets remain, with their transparency and scale preserved. House and caret are original, unmodified Phosphor regular SVGs, vendored and precached with the existing icon set. Gradients are functional UI styling requested by the user, not substitutes for image assets.
- **Copy/content:** same Bills title, subtitle, month, totals, category/schedule facts and payment/edit actions. Tomorrow is limited to a bill due the next day in the current month. Paid, cash-not-logged, linked-account and non-due states use existing financial data.

## Functional verification

- All 14 Node regression suites passed; theme tests additionally verify both gradient endpoints across palettes and custom color extremes. Theme checks were rerun after the hue refinement.
- Browser workflows passed: keyboard expansion/collapse, one open row at a time, inert closed controls, moving one payment button between header and details, persistent List/Calendar selection without replacing its track, calendar day actions, mark-paid-only, cash deduction and reversal, edit/save/cancel, saved past amounts, annual bill creation/deletion, and account/month disclosure isolation.
- Motion checks passed with normal animation, the app’s Reduce motion setting, and OS reduced motion. Calendar switching animates the persistent indicator and content; disclosures expand inline without financial mutations.
- 681 layout states passed with no console errors: 28 themes × four skins × two widths × closed/expanded/calendar; plus large text, desktop and long names/amounts. Additional checks cover empty Bills, non-due annual schedules, and a customized nav containing Bills without a duplicate Home halo.
- Offline checks passed with a fresh v5.78.0 shell and icon cache: disclosure, mark-paid-only/reversal, unchanged account cash, calendar choice and reload persistence.
- JavaScript syntax and whitespace checks pass. App, changelog, version.txt and service-worker cache agree on v5.78.0.

## Open questions

None blocking. Browser tests use headless Chromium; physical-device animation performance remains a follow-up check.

## Implementation checklist

- [x] Selected reference resolved and inspected.
- [x] Theme-aware Soft Halo control, disclosure, primary action and navigation implemented.
- [x] Existing payment/history behavior preserved and tested.
- [x] Full and focused comparison performed after fixes.
- [x] Responsive, reduced-motion, theme and offline checks completed.

---

# Dashboard month browsing and everyday forms — v5.77.0

final result: passed

## Result

The approved dashboard now has visible month arrows, a native month picker, and a return-to-current-month action. Historical views retain the same visual structure and show recorded month-end cash, money in/out, the last four entries in that month, and its bills. History links open the selected Ledger date range or Bills month. Historical views do not present current daily allowances as past budgets. Existing daily/weekly calculation behavior is preserved.

Add Entry places manual category selection beside Amount, with custom categories and protection against automatic guesses overriding a manual choice. Details keeps account, date, pending status, splitting and recurrence. Ledger editing uses a labelled, aligned grid and closes the row menu when opened. Bills have compact rows, short dates, a visible Mark paid action, and a menu for paid-bill reversal, optional cash logging, editing and deletion.

Accounts overview quick entry opens with focus on Close rather than an input. Amount and description are together, with the Add action in a separate footer fitted to VisualViewport height and offset. The form body scrolls independently. Close, Escape, Back and saving release focus handling and viewport listeners. Frequent templates no longer call an undefined helper or force the keyboard open.

## Evidence and verification

- All 14 Node regression suites pass, including new month selection, leap/year boundaries, recorded cash-flow and historical bill-status checks. Existing banking, daily allowance, pending purchase, backup, recurring entry and account-isolation checks pass.
- Browser workflows pass: month picker/arrows/reset, $6,320 November month-end balance, $2,500 in/$1,180 out, month-scoped Ledger/Bills, preserved financial data, manual/custom categories, transfer/split layouts, edit/save/Undo/cancel, paid/deduct/reverse bill actions, quick-entry pending/transfer saves, no initial input focus, browser Back, modal cleanup, and 320×480 Save visibility.
- 1,368 layout states pass: 28 themes × four skins × two phone widths × six views, plus 200% text checks on Gengar/Bears/Light and desktop checks. Screenshots were reviewed for dashboard/history, entry/editing, Bills and quick entry. Large-text category/type controls and month navigation were adjusted after visual inspection.
- Software keyboard space was simulated using VisualViewport height/offset; Add stayed inside the visible area. This does not replace physical Android/iOS keyboard testing.
- A fresh v5.77.0 service-worker cache was tested offline: month browsing, manually categorized entry, accounts quick entry, and saved balances/transactions survive reload. Frequent quick-entry templates fill and save without errors or automatic input focus.
- JavaScript syntax, release metadata and whitespace checks pass. Version, changelog, version.txt and service-worker cache agree on v5.77.0.

Browser scripts, state data and before/after captures are in `/workspace/setup-audit/flow-5770/`; `matrix.json` records the full layout run. The selected Cloud app remains on port 8850 for an optional preview.

---

# Daily allowance, manual bank matching, and compact entry — v5.76.0

final result: passed

## User requirements and resulting behavior

This follow-up explicitly replaces the previous Home-only weekly cap. Home and Weekly now use the same monthly dynamic daily allowance and current-day progress calculation. Weekly target/overage stays independent. The reproduced example shows **$200 daily** in both places and **$112 over** the weekly target; the Home daily calculation explains the shared rule rather than capping it to zero.

Manual bank matching opens as **Update balance**: one balance field, a clear Available/Posted choice, an adjustment preview, and one save action. There is no mandatory note or checkbox for this direct method. A dated, excluded-from-weekly-spending Adjustment entry records a nonzero difference; prior entries and opening balance are preserved. An exact match only saves the checkpoint. Available-balance matching carries recorded pending purchases once, keeps them pending, and saves the chosen basis per account. Credit/loan matching uses posted balance owed, not available credit. Detailed statement review remains a separate mode. Both methods retain separate draft inputs and existing review selections.

A **Match bank** shortcut beside the dashboard balance opens this flow directly. Add Entry puts type, amount, description, and Save together. Collapsed Details retains account, category, pending state, date, splitting, recurrence, and frequent templates. Native form submission, amount Next, synchronous category inference on save, and non-submit split/calculator controls keep keyboard entry predictable.

## Browser evidence

Artifacts: `/workspace/setup-audit/ease-5760`.

- Before captures opened: `before-add.png`, `before-bank.png` at 390 × 844.
- Final captures opened: `after-add.png`, `after-bank.png`, `entry-short-final.png` (320 × 480), `daily-home.png`, `daily-weekly.png`. The Home/Weekly case is real calculation data, not mocked output values.
- Additional captures: `final-entry-gengar.png`, `final-entry-bears.png`, `final-entry-light.png`, matching `final-bank-*` images, `zoom-*`, desktop entry/bank, `final-home.png`, and `offline.png`.
- Date/time: November 27, 2026 at 18:00 UTC, America/Chicago; Chromium, isolated local test accounts, deviceScaleFactor 1. No customer data or bank connection is involved.

## Findings and fixes

- **[Resolved] Daily rule mismatch:** Home previously showed the lower of the monthly daily allowance and the weekly remainder; Weekly showed the allowance itself. Removed the extra cap and its explanatory caption, reused the common monthly calculation, aligned the daily bar, and clarified the displayed amount as daily allowance. Saved plans/targets are not rewritten by changing views.
- **[Resolved] Manual matching required too many steps:** the direct method replaces transaction-by-transaction checking for a manual balance correction. The detailed review is still available. Currency input accepts ordinary dollar signs/grouping, with exact cents validation. Current and target balance basis is explicit, including pending amounts and historical dates.
- **[Resolved] Entry core fields were separated by status/settings:** moved description immediately after amount and collapsed less-used fields. The default and short-phone core flow passes bounds checks with no field hidden behind Save.
- **[Resolved] Sticky Save covered description at 320 × 480:** the shared page reserved navigation plus another 30px, causing the sticky footer to rise too far. The entry page now reserves exactly navigation space, and the cover uses that same height. Post-fix field and button rectangles do not overlap.
- **[Resolved] Global keyboard Done blocked the compact form:** explicit handlers and the new native form now own Next/Save. Description blur runs category inference before saving; split buttons are explicitly non-submit. Tested typed entry, Pending, splitting, transfers, destination accounts, and missing-entry return to review.

## Verification

- All **14 Node suites passed**. Added coverage for independent daily/weekly values, the $200 daily/$112 weekly-over example, available versus posted manual matching, formatted/invalid inputs, negative and zero balances, pending carry/preservation, changed-pending detection, no-op matches, debt semantics, stale storage, and atomic rollback.
- Browser functional workflow passed: shared daily allowance/progress, dashboard bank shortcut, keyboard entry, pending/split/transfer/selected-account routing, small-phone core field visibility, direct Available/Posted balance updates, preserved pending and weekly spend, exact matches, remembered basis, separate drafts across reload, detailed review, add-missing-entry return, stale-tab protection, quota rollback, and debt direction. No uncaught errors.
- **1,134 static UI states passed:** 28 themes × four skin choices × 320/390px × five states (basic entry, entry details/split, quick match, detailed review, Home), plus 12 enlarged-text and two desktop states. Static checks use settled/reduced-motion pages and inspect the active modal rather than background inputs. Results: `matrix.json`.
- **227 additional Home states passed** after the balance shortcut: all themes/skins/phone widths plus Gengar, Bears, and Light at 200% text. No horizontal overflow; balance shortcut remains usable.
- v5.76.0 service-worker **offline** reload and persistence passed. While offline, direct balance matching updated the actual account without changing discretionary spending; keyboard entry/category inference saved, and a second reload retained both changes and the shared daily amount. Cache version verified.
- Syntax, diff whitespace, cache/version/changelog consistency checked.

## Visual and accessibility checks

Existing theme color roles, mascot assets, typography preferences, and icon library remain. No new visual system, extra cards, security claims, or external bank services were added. The compact form uses normal 44–52px controls. Matching retains accessible modal focus, close/escape, labeled inputs and status/error feedback. Long detail/review content and large text can scroll; sticky actions remain reachable. The authentic Home layout and graph remain intact.

## Limits

Physical device keyboards and screen readers were not tested; verification uses Chromium emulation and real browser interaction. Available matching reflects **pending purchases recorded in this app**, which the UI states. Bank balance corrections are manual Ledger adjustments, not imported purchases. The dynamic daily amount is a monthly allowance, while the weekly target is an independent spending goal.

---

# Midnight Ledger dashboard QA — v5.75.0

final result: passed

## Target, viewport and evidence

The user explicitly chose **the original set's displayed option 3**, Midnight Ledger, rather than the later refinement set. Source visual truth: `/workspace/generated_images/exec-c880fdcf-5d18-468a-af31-5d455ac9f0a0.png`. Original pixels: 852 × 1846; normalized copy: `/workspace/setup-audit/midnight-5750/visual-target-390.png` at 390 × 844. Implementation: `/workspace/setup-audit/midnight-5750/mock-state-final.png`, 390 × 844 CSS/pixels, deviceScaleFactor 1, Chromium, America/Chicago, Friday November 27, 2026. No browser/device chrome is included.

Combined full-view evidence, opened and reviewed: `comparison-final.png` in the same directory (source left, implementation right). Focused combined evidence also opened: `comparison-money.png` and `comparison-ledger-bills.png`. Initial comparison: `comparison-initial.png`. The full-view comparison was repeated using the final v5.75.0 capture.

The visual fixture renders the shared mock values ($6,254.75 balance, $48.60 daily room, $182.35 weekly room, four specified entries, two bills) through the actual dashboard component. It is a local test fixture, not production budget logic. Separate tests use real calculations; the actual fixture's uncapped daily allowance exceeds the weekly remainder and correctly triggers a weekly cap. No sample amount is hardcoded in production.

## Comparison history and fixes

1. **[P2, resolved] Mobile vertical density hid upcoming bills.** Initial capture placed the end of Bills at y877 while navigation started at y774. Tightened header/section spacing and row rhythm, retained 48px transaction/bill targets, and reduced the shallow chart height. Final capture places all four activity rows and both bills above navigation: Bills ends y769, nav starts y774. Large balances, font settings and explanatory states may require normal vertical scrolling.
2. **[P2, resolved] Large-text labels overlapped and the balance split a final digit onto another line.** The 320px/200% text capture exposed overlap despite no document overflow. Navigation now grows with text size and constrains labels to their own tap areas; the money display responds to viewport width. A post-fix screenshot (`enlarged-gengar.png`) and targeted assertions verify separate, reachable labels and an intact balance. Calculations use bounded scrollable dialogs, keeping Close/Open Planner reachable.
3. **[P2, resolved] Dynamic daily cap was unexplained.** Today now labels a binding weekly cap or an exhausted weekly limit. Tapping either amount opens the corresponding calculation. Real-calculation reproduction of the user's state shows $0.00 Today and $112.00 over this week; the daily dialog explains that new spending adds to the weekly overage. No formula, target, stored plan, or financial history is changed by this clarification.

## Required fidelity surfaces

- **Fonts and typography:** existing Plus Jakarta Sans is the closest matching available font for Gengar; weights and tabular amounts follow the selected hierarchy. Existing theme/System/Terminal preferences remain. Large balance, paired allowance figures, 14px merchant labels, and aligned 15px amounts retain the reference's rhythm. Narrow/enlarged text flows vertically. Display values remain intact at the checked large-text size.
- **Spacing and layout:** full-width shallow graph replaces the former half-width graph; Today/This week remain paired at ordinary phone widths and stack when large text needs room. Four Ledger rows and two compact bills form unboxed sections. Flat navigation uses a shared height variable so sticky entry actions and content reserve the correct space. Desktop retains a centered readable column and side-by-side activity/bills.
- **Colors/tokens:** all styling uses theme/skin roles for background, text, borders, accent, action ink and over-limit danger. Gengar violet, Bears navy/orange, and light palettes were visually inspected; existing palette tests cover all 28 themes. No fixed purple palette is imposed on other themes.
- **Image quality and asset fidelity:** the supplied local Gengar/Doberman/sports artwork is retained rather than the mock generator's redrawn mascot. Merchant and bill icons are original, unmodified Phosphor 2.1.1 assets, vendored with the existing MIT license and added to the offline cache. No synthetic illustration or custom SVG replacement was introduced. The canvas chart is actual local financial data.
- **Copy/content:** date and chronology match November 27. Activity and bill copy uses real descriptions, amounts, status and due dates. Today keeps its actual spent caption rather than inventing a saved fixed daily denominator. The source's seven date labels become three legible date labels. Existing balance privacy and More insights remain available. These are intentional production adaptations, not missing product content.

## Verification

- All **14 Node suites passed**, including new assertions for binding daily caps, exact weekly exhaustion, the user's $112 weekly overage, and avoiding a false daily-overage label.
- Browser primary workflow passed: equal daily/weekly capped amounts; $0 Today/$112 over week; both calculation dialogs; Open Planner and return Home; Home active state; privacy; Add; filtered Ledger row navigation; bill navigation; expanded history. UI exploration preserved transactions, opening balance and plan values.
- **224 phone theme/skin/width states passed:** all 28 themes × four skin choices × 320/390px. Four Ledger rows, broad graph, usable nav dimensions and no horizontal page overflow in each state. Matrix: `/workspace/setup-audit/midnight-5750/matrix.json`.
- Gengar/Bears/Light at 200% text/320px passed post-fix overflow, nav-label bounds, reachable dialog controls and screenshot inspection. A 1440 × 1000 desktop capture and empty-account state passed. No uncaught page errors in successful browser runs.
- v5.75.0 service-worker offline reload passed with all six new icons cached. The real $0 Today/$112-over state and calculation dialog worked offline after selecting the account.
- Syntax, whitespace diff, release/cache/version/changelog consistency checked.

## Follow-up polish and limits

- P3: supplied pixel mascot art differs from the generator's illustration; preserving the app's authentic theme artwork is intentional.
- P3: at 200% text on a narrow phone, some navigation words wrap across lines while remaining legible and separated. Physical-device large-text and screen-reader review remain outside these emulator checks.
- The additional weekly-cap caption and long real descriptions may add vertical scrolling. Persistent controls remain reachable; no attempt is made to force every state into a fixed-height poster.

## Implementation checklist

- [x] Resolve and compare the original selected image.
- [x] Implement the full-width graph and paired spending room.
- [x] Preserve four Ledger entries, upcoming bills, theme roles and working actions.
- [x] Explain the weekly cap and the reported $112-over state.
- [x] Fix captured P2 issues and verify post-fix evidence.
- [x] Pass required functional, visual, responsive and release checks.

---

# Everyday workflows QA — v5.74.0

final result: passed

## Scope

The user approved all seven recommendations from the November 25 product review: saved bank-review drafts, compact Bills, polished entry controls, immediate Undo, Pending/Posted purchases, irregular bill schedules, and account archiving. All use on-device data. The existing Daily Snapshot Home, small seven-day graph, four recent entries, theme identities, and offline model remain.

## Implemented behavior

1. **Resumable bank reviews.** Statement date, target, and checked entry identities save locally per account. Close, browser Back, immediate reload/pagehide, and backgrounding retain the draft. Add missing transaction returns to the same review. Saving a zero-difference match clears the draft. Financial changes in another tab prevent an obsolete match from being saved. Draft-only writes merge their field rather than overwrite financial data. Storage failures preserve the open review and offer an explicit close-without-saving action.
2. **Compact Bills.** List is the default; Calendar is a saved view choice. Unpaid occurrences sort before paid ones, by due date. Loan/card linking is in Edit, and existing links appear as captions. Add and other-month schedules stay collapsible. Calendar payment shortcuts remain available.
3. **Entry polish.** Native Expense/Income/Transfer and Posted/Pending radios have large segments. Splitting and monthly recurrence have shortcuts. Save remains reachable while scrolling; its background covers the reserved area above navigation. Split fields remain reachable, including at a short viewport height. Normal and split saves honor the selected account, commit atomically, and report storage failure.
4. **Immediate Undo.** Individual deletion, edits, posting, bulk deletion, and bulk category changes offer one latest-action Undo in Ledger. It restores transaction order, amounts, and metadata. Expected stored data is checked before rollback; newer changes are not replaced. Existing restore points remain available for deeper recovery. Programmatic bill reversals opt out to avoid undoing half a payment workflow.
5. **Pending/Posted purchases.** Legacy entries are posted. Pending applies to manually recorded purchases, not income, transfers, or bill-payment records. Pending expenses affect available money/spending using their recorded date; posting updates the same entry and does not deduct again. Ledger provides a badge, filter, inline edit, and quick Mark posted. Bank matching omits pending purchases and reports their count. JSON backup and CSV export/import retain status.
6. **Irregular bills.** Monthly, quarterly, yearly, and one-time schedules share occurrence-date and amount helpers across Home, Bills, tracked reserves, health, reminders, and forecasts. Anchored dates handle short months and leap years. Paid occurrences retain their original dates/amounts after edits. Manual reserve preferences remain independent. Linked payments and cash deduction/reversal still work.
7. **Account archives.** Zero-balance closed accounts can be archived while keeping their complete data. At least one active account remains. Pending purchases, unresolved current-month bills, and incoming linked bill payments prevent archival until resolved. Archived accounts leave everyday pickers/overview and active debt/retirement planning lists, and pause schedules. Net-worth movement still includes their historical transactions. Manage accounts restores them; schedules stay paused until explicitly reviewed and re-enabled. Full backups and exports preserve archived history.

## Visual evidence

Directory: `/workspace/setup-audit/everyday-5740`. Captures use isolated test accounts, Chromium, fixed November 25, 2026 at 18:00 UTC, America/Chicago. Phone screenshots are 390 × 844 CSS pixels with no density normalization. Desktop captures use 1440 × 1000. Source reference is the existing approved Daily Snapshot style and the user's approved fresh review captures, not a new generated mockup.

Opened and reviewed: `entry-final-bears.png`, `entry-gengar.png`, `final-bears-bills.png`, `final-gengar-bank.png`, `final-bears-ledger-accounts.png`, and initial functional Undo/draft/account captures. Initial functional captures had transient notifications; the clean `final-*` matrix captures and final entry capture are the delivery evidence. Existing surface, font, action, divider, and semantic tokens are used throughout.

Final evidence also includes `desktop-bears-add.png`, `desktop-bears-bills.png`, `offline-bears-bills.png`, and `zoom-bears-bill-edit.png`. Browser records are in `matrix-results.json` and `resilience-results.json`.

## Verification

- All **14 Node test files passed**. New coverage exercises anchored schedules, leap/short months, forecasts, paid-occurrence history, pending reservation/same-entry posting, atomic split failures, Undo safeguards, local draft isolation, and archival history/schedules. Existing test harness dependency lists were expanded without dropping their assertions.
- Main browser workflow passed: entry/posting/Undo, draft close/reload/missing-entry return, bill payment/deduction/reversal, linked loan payment, preserving paid history after edits, irregular schedule creation/month navigation, and archive/restore with unchanged account data.
- Additional browser edges passed: pending split entry, simulated split storage failure without partial rows, selected-account routing, quick pending entry, bulk category/delete Undo, draft backup/restore, obsolete-review protection, explicit draft-failure recovery, archived-history backup, and CSV status round-trip.
- Existing browser suite: **30/30 passed**.
- **2,240** normal page/theme/skin/viewport states passed: all 28 themes × no skin/all three skins × 320/390px × ten views. Included Home, Add/split, Ledger/Undo, Bills/list/calendar/edit, Manage/archives, wallet, and bank review. No horizontal overflow, unusable wallet/modal height, or undersized visible native page buttons in tested states.
- **224** final bill-editor rechecks passed after the enlarged-text correction.
- **27** enlarged-text states passed at 200%/320px for Gengar, Bears, and PowerShell. Initial QA found an 8px Save/Cancel overflow; wrapping flexible buttons fixed it.
- **20** desktop states passed across Bears, Light, Gengar, and PowerShell with remote fonts blocked to exercise fallback typography.
- Four final entry configurations passed, including a 320 × 480 viewport and split-field access above the sticky footer. A final decorative footer cover removes peeking content below the Save action.
- Offline v5.74.0 reload retained pending status, draft selections, schedules, and archive metadata. Offline bank review/save, Bills, and archived-account restore worked.
- Targeted browser checks passed for immediate pagehide draft flushing, Back closing/saving the review, status-filter clearing, escaped imported bill fields, archived closing-transfer totals, and inactive card/retirement planning and contribution guards.
- Zero uncaught page errors in completed successful browser runs. Syntax, diff whitespace, and synchronized app/cache/version/changelog checked.

## Limits

Immediate Undo is the latest eligible Ledger operation in the current session; restore points provide longer recovery. Archive deliberately requires a zero balance and resolved links/bills. Pending state is manual purchase metadata and follows existing date/budget rules. Matching does not connect to a bank. These are browser/emulator checks, not physical-device, native-permission, screen-reader, or whole-app security certification. No sign-in, cloud sync, bank access, or new external financial service was added.

## Bank review follow-up — v5.74.1 (November 27, 2026)

Reproduced the confusing first-review state: a $100 opening balance and a posted $20 purchase appeared $20 apart from an $80 bank balance because no entries started checked. New reviews include eligible posted entries; saved reviews retain deliberate selections. Posted comparison and pending reservation are explained separately. Bulk selection covers all search results, including beyond 100 rendered rows.

Added an explicit adjustment path only when all posted entries are checked and a nonzero difference remains. It previews date, amount, direction, and resulting posted balance, requires a reason plus an unchecked-by-default consent control, and commits the new Ledger entry/checkpoint/draft clearing in one storage write. Cash, debt, and card-credit directions are covered. Existing entries/opening balance are preserved; adjustments are excluded from weekly spending. Failed writes restore transactions, match, and draft together. Changes to the target/date clear adjustment consent; adjustment consent is never restored from drafts.

All 14 Node suites passed, including added adjustment validation, positive/negative cash and debt direction, pending/future exclusions, stale storage, and rollback checks. Chromium workflow passed for initial match, pending amount, ordinary non-mutating save, deliberate adjustment, draft close/reload, 150-entry bulk checks, search scoping, and 320/390px widths across Gengar, Bears, Light, and PowerShell. No uncaught page errors. Fresh screenshots inspected: `/workspace/setup-audit/dashboard-mocks-20261125/bank-after-match.png` and `bank-after-adjustment.png`. The adjustment screenshot shows the lower scroll position and reachable action; no device/native bank connection is involved.
