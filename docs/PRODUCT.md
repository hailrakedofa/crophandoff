# Why this is a desk, not another image compressor

**Primary user:** the person at a small shop or publication who shoots once but ships a bundle several times per week. They already know which part of a photograph matters. The cost is repeating crops, missing a bad one, and figuring out which variant is ready for delivery. A new product, recipe, news item or promotion restarts the same work.

**Evidence, not a download forecast**

- [Squoosh user request #1406](https://github.com/GoogleChromeLabs/squoosh/issues/1406): an author describes repeatedly selecting one file, re-importing settings, resizing and downloading it, then requests batch ZIP output. Other contributors discuss different approaches. This supports the repetitive import/export pain; one thread does not establish market size.
- [MDN, responsive images / art direction](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Responsive_images#art_direction): a suitable crop, rather than simply a smaller image, is often needed to keep the subject legible on a narrower placement.
- [Shopify Help Center, uploading images](https://help.shopify.com/en/manual/online-store/images/theme-images): image ratios and focal points both matter for storefront layouts. Shopify already provides its own focal-point handling and CDN optimization. A user who *only* needs Shopify delivery does not need to add this tool.
- [XnConvert](https://www.xnview.com/en/xnconvert/) is a mature desktop batch converter and recommends itself when format breadth, repeated transformations or very large folders matter. [Squoosh](https://squoosh.app/) specializes in visual compression comparisons and local processing. They are reasonable existing alternatives, not straw men.

**Chosen gap:** combine per-photo and per-output art direction, simultaneous proofs, a reusable placement kit, change-sensitive review, and an offline delivery package that another person can inspect without installing anything. This workflow is a hypothesis, not evidence that competitors cannot perform any of the individual steps or that many people already use this application.

**First trial to run after consent:** ask three people who already prepare recurring product/editorial packs to bring one real, authorized shoot. Compare elapsed hands-on time and rejected crops to their actual toolchain. Observe whether they choose to reuse a kit without prompting in a later session. These interviews and measurements have not been performed. No telemetry is built in.
