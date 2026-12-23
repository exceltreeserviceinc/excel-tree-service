# Excel Tree Service Inc. — website starter

A lightweight, multi-page HTML/CSS/JavaScript website starter. No framework or build step is required.

## Preview locally
1. Unzip the project.
2. Open `index.html` in a browser, or use the Live Server extension in Visual Studio Code.
3. Keep the `assets`, `css`, and `js` folders beside the HTML files.

## Included
- `index.html`: designed homepage with service overview and estimate request form.
- `about.html`, `services.html`, `gallery.html`, `service-areas.html`, `contact.html`: starter pages.
- `css/styles.css`: responsive visual system.
- `js/main.js`: mobile navigation, current year and SMS estimate form.
- `assets/excel-tree-service-logo.png`: supplied company logo.

## Important estimate form behavior
The form prepares a text message to Rafael at **(925) 766-2265**. It does not send a text automatically. The customer reviews and sends it in their own messaging app. Customers can add project photos directly in the text conversation after it opens.

The SMS body parameter works on many mobile devices, but behavior can vary by operating system and browser. Test it on both iPhone and Android before launch.

## Before publishing
- Replace the sample hero background photo with a licensed photo of the company's own work or a properly licensed stock photo.
- Add real project photos to the gallery.
- Confirm the exact service-area cities and all advertised services.
- Verify any licensing, insurance, certification and experience claims before adding them.
- Add the final business address only if the company wants it publicly displayed.
- Test every phone, email and navigation link.
- Connect the existing domain only after the new site is tested.

## Publishing at no hosting cost
A static site like this can be hosted on a free Cloudflare Pages plan. Create a GitHub repository, upload the project files, connect the repository to Cloudflare Pages, and then add the existing domain in Cloudflare Pages' custom-domain settings. Domain registration/renewal remains separate and may still have a cost.

## Tree Permits & Resources update — December 21, 2026

The new `permits.html` links to official resources for all 19 incorporated cities and towns in Contra Costa County, plus county resources for unincorporated areas. Where a dedicated application is not published, the directory identifies planning or public-works resources or the city's official municipal code. It intentionally does not copy requirements or fees.

### Preview and upload
- This package is based on the original starter archive, not a fresh checkout of your GitHub repository. Preserve any changes you have made since then.
- Open the extracted `excel-tree-service/permits.html` locally. Open the navigation, follow the estimate button to the homepage, and check the links on desktop and mobile.
- For the update, merge these files into the existing website folder: `permits.html`, `index.html`, `about.html`, `services.html`, `gallery.html`, `service-areas.html`, `contact.html`, `css/styles.css`, `js/main.js`.
- If you have edited any of those files since the starter was created, merge only the new navigation/footer links and the CSS additions rather than overwriting your edits. The JavaScript change fixes line breaks in the existing SMS body.
- Keep the existing folder structure: your Cloudflare Worker is configured to serve `./excel-tree-service`. Do not add a second nested folder.
- Create a separate GitHub branch for review, rather than committing to the production branch. Merging or committing to main may automatically deploy to Cloudflare; only do this when ready to publish.
- The existing starter pages still contain unfinished content; this update does not replace that content.

### Maintenance
Every six months, open the official target pages and check their relevance. Update the corresponding href in permits.html if a city moves its information. Confirm the updated link is on an official city or county website or its designated municipal-code publisher. After reviewing all links, update the review date. No fees or specific ordinance thresholds are duplicated on this page.
