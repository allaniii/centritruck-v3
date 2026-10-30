# Dependencies and assets

Dependencies are pinned and resolved in `package-lock.json`. Source releases and installed distributions supply their authoritative licenses.

| Package               | Version | License / purpose                    |
| --------------------- | ------- | ------------------------------------ |
| @supabase/supabase-js | 2.118.0 | MIT; browser and Edge backend client |
| Chart.js              | 4.5.1   | MIT; charts                          |
| Motion                | 14.8.0  | MIT; JavaScript page/dialog animations |
| Leaflet               | 1.9.4   | BSD-2-Clause; map rendering          |
| Vite                  | 8.3.4   | MIT; build/development               |
| @electric-sql/pglite  | 0.3.14  | Apache-2.0; PostgreSQL test runtime  |
| linkedom              | 0.18.12 | ISC; DOM unit tests                  |

The generated truck photo lives in `public/images/login-truck.png`; see SCREENSHOT_MAP.md for its prompt and intended use. The SVG icon paths were authored in this project. The original screenshot files were supplied by the user and are included as implementation references, not production content or evidence of company ownership of depicted assets.

OpenStreetMap data/tiles and OpenRouteService responses have separate attribution and usage requirements. Keep the visible map attribution and the provider credit in route estimates. Neither maps nor charts are fabricated screenshot images.

Poppins (400, 500, 600, 700) is bundled locally in `public/fonts` to match the reference typography. It is distributed under the SIL Open Font License 1.1; see `public/fonts/OFL.txt`. Arial / Helvetica / sans-serif remains the fallback.
