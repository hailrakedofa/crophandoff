# CropHandoff 1.1.1 · release checks

**Result:** actual double-click-style portable HTML entrypoint passed in Linux Chromium 158.0.8127.0, with the browser context offline. This is not native Windows/macOS testing.

| Check | Evidence |
|---|---|
| Portable boot | Opened the built single file directly via file://; the two generated demo sources and three output proofs appeared. No network traffic to HTTP/S or uncaught page errors in the tested flow. |
| Default handoff | Clicked the actual export button; independently opened the downloaded ZIP, checked CRCs, decoded all six images with Pillow, and matched dimensions to the JSON manifest. |
| Real image ingestion | Imported a synthetic three-band PNG; the demo was replaced, not delivered accidentally alongside it. Additional JPEG and WebP inputs were successfully imported in the real browser. Rejected invalid bytes and oversized dimensions without disturbing the desk. |
| Crop fidelity | Applied a custom kit, set a default left focal point using only keyboard, overrode the square's focus to the right. The downloaded PNG center was blue (rightmost band). Matte color and center band matched in a second output. An upscaling-blocked output was missing from the files and present in manifest.skips; proof link paths matched the files. |
| Review | Set alt text + credit with literal angle brackets and ampersand; approved only one of two photos. The reviewed-only ZIP contained exactly its three outputs, escape-safe text in the proof sheet and the correct line-level review flag. Changing the effective crop cleared its review mark. |
| Save and portability | Saved a named user kit, reloaded the file and read the desk and photo from IndexedDB. Downloaded a full desk backup; cleared the tray, restored it and verified the exact source name and kit. A corrupt replacement failed and left the prior desk intact. |
| Small layout | Chromium viewport 390 × 844; no horizontal page overflow. Also checked 280, 320, 360 and 1280 px widths with a 72-character unbroken kit/output title and 138-character filename in Review. Preview cards retain focus after Enter. Evidence at desktop and narrow viewport in screenshots; not a claim about an actual phone or Safari. |
| Geometry oracle | 8,100 combinations of source/output/relevant focal positions compared to an independently written aspect-ratio and containment invariant; fixed edge and letterbox examples, no-upscale rules. |
| Archive / image oracle | Actual rendering pipeline and ZIP writer also ran via a separate Skia canvas adapter; Python zipfile/Pillow decoded JPEG, PNG and WebP; all six signatures/dimensions/CRCs, 75 solid-color crop sample points and five matte sample points passed. Native raster output is an oracle, not a substitute for the real Chromium run above. |
| Pure unit checks | 11 test groups: dimensions/crop constraints, malformed kits, indexed collision-resistant names, escaping, traversal/duplicate ZIP names, CRC vector, PNG/JPEG/WebP header guard incl. animated WebP, review revision identity. |
| Toolchain | Node v24.24.0; Python 3.12 + Pillow and Playwright for tests. No runtime npm or Python dependencies in the delivered HTML. |

### Art-direction workspace (1.1.0)
- Checked the source filmstrip by keyboard, including focus transfer at both ends. The Framed output view matched every RGBA byte of the saved 100×100 PNG after clicking a known position in the source. The review desk displayed six actual output previews for two source images.
- At 280, 320, 360, 390, 640, 768, 1280 and 1920 CSS px, there was no horizontal document overflow. Checked visible, focus-stable placement selector on narrow displays, selection indicators, 12 palette contrast pairs and mobile/desktop control placement. These checks are not a WCAG certification.
- The baseline and redesigned interface were captured at identical viewports: 1280×850 and 390×844, both at device scale 1. First use shows the same two original sample images in each version. Further paired captures show two newly imported, original citrus studies and an intentionally empty desk. Separate images show the redesigned framed output, review sheet and injected storage failure. Captures contain no user data.
- A separate rational-arithmetic oracle drives the real browser export with coordinate-encoded landscape and portrait PNGs. Four focus positions × two sources × six eligible destinations = **48 decoded outputs**, plus eight expected no-upscale skips. Its 3,696 pixel/matte comparisons passed; 960 one-to-one pixel samples matched exactly across all RGB channels. Maximum deviation from the resampled coordinate ramp was 1.0 channel level. A repeated export was byte-identical, restored outputs matched, and both original source byte streams survived a backup/restore.
- The full MIT notice is included in the source and embedded in the standalone HTML itself.

### Review keyboard continuity (1.1.1)
A real Chromium regression reproduced the 1.1.0 defect: activating Save notes replaced the focused button and moved focus outside the source row. The patched review preserves an existing row control by immutable photo ID and role, restores the dialog scroll and anchors that control to its former visible position. It does not forcibly focus a clicked control if that activation did not focus it in the first place.

The regression drives the final photo in both a two-photo and a 24-photo workspace, at 1280×850 and 390×844. The first and last photo intentionally share a filename. Across 24 repeated Save notes, Discard note draft and Mark reviewed activations (keyboard and pointer), control position changes by no more than two CSS pixels, the next Tab follows the expected local action, the original first-photo draft survives, and the resulting approval state and notes survive a reload. A separate header-focus case checks that refreshing the sheet does not steal focus from an unaffected control. Release evidence includes the last-photo focused controls after the actual keyboard flow on both viewports.

### Independent-review regressions carried over from 1.0.1
- An already initialized user workspace was subjected to a transient read transaction abort and a denied IndexedDB factory open. Exact independent snapshots (including SHA-256 of original compressed image bytes and the storage revision) remained unchanged. Error state leaves the editing desk inert; no sample write is attempted. Retry and clean reload restore saved data.
- Explicit temporary workspace following read failure does not touch the saved workspace and exports a backup of temporary changes. Intentionally empty saved workspaces remain empty after a clean reload.
- Simulated `QuotaExceededError` in the real IndexedDB write path: original snapshot preserved, pending edits accessible, mobile warning visible with role=alert at 390 px; a second fault inside the Review dialog showed an in-dialog alert and the note draft survived retry. Retry commits the same desk only if revision still matches. These are controlled fault injections; actual OS quota exhaustion is not claimed.
- Two tabs in the same browser started from the same revision. One saved a change. The stale tab was prevented from changing that committed snapshot; continued editing and visibility-triggered saves did not replace it. Unsaved edits could be backed up; reload returned the latest save. A synthetic unversioned 1.0 snapshot was loaded intact, then upgraded by the next real edit. This protects 1.0.1+ writers; close older versions before using the same local desk.
- Edited descriptions on two photos, saved first, verified second draft after re-render and full reload; reviewed-only export blocked until pending drafts are saved/discarded. Full backup includes drafts.
- Real Pillow animated PNG, WebP and GIF fixtures rejected by input flow. Additional parser unit fixture placed an APNG control chunk after 1.1 MB metadata; chunk scan rejected before browser image decode.

### Reproduce
1. `python3 build.py`; run Python tests/portable-build.py to compare two rebuilds and verify the embedded license and parsed script hash. `npm test`.
2. Install Python Playwright + Pillow in a test environment. Point `CHROMIUM_PATH` to an existing Chromium executable or use Playwright's regular Chromium installation; run `python tests/browser.py` and `python tests/storage-browser.py`. Then run `python tests/ui-browser.py`, `python tests/pixel-oracle.py`, and `python tests/review-focus.py`. Optional `EVIDENCE_DIR` names an existing writable directory for screen captures. EVIDENCE_DIR is required for the optional tests/capture-workspace.py comparison utility; set ARTIFACT to select a different standalone.
3. Optional separate raster path: make `@napi-rs/canvas` available to Node (QA dependency only), `node tests/native-raster.cjs sample.zip`; `python tests/verify_pixels.py sample.zip`.
4. Also test against local originals and visually review subject framing before handing the delivery to a client.

### Boundaries & unverified cases
- No native Windows/macOS/Android or Firefox/Safari test; no assistive-technology walkthrough. Browser profile-origin persistence for local files differs by browser.
- No human editor or buyer interviews and no trustworthy forecast of downloads. The application needs no paid API or hosted backend.
- Full quota exhaustion, 24-source/96MP memory profiling and digital prepress/ICC proofing not tested. Input headers are bounded and inspected before full image decode; browser encoder output is not byte-identical across implementations.
- Original artwork and fabricated test files only. No user photos, site tokens or third-party bundled code in the download.
