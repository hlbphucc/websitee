# Readora

Open index.html after extracting the archive. For GitHub Pages, place the contents of Readora at the publishing root. Keep the relative folder layout. External artwork requires internet access.

## Updating the library

Edit chapters/<slug>.json or copy an existing file with a new lowercase slug. Use a title, cover URL, and chapters array. Set isNew to true for the Mới shelf. Each chapter needs a unique positive integer id, name and an ordered images array. Keep IDs stable for bookmarks. Use HTTPS URLs or paths relative to index.html.

Run `python build.py` from this folder after changing JSON or adding local images. Commit the regenerated catalog.js with the source data. No server or build step is needed to read the supplied version.

The original repository omitted page images for Frieren, Hunter × Hunter, Ichi and Komi and the Hunter × Hunter cover. Restore matching filenames or replace the paths with authorized artwork, then rebuild. Four other catalog titles have covers only. Remote images are checked at display time and failed pages offer a retry button.

The profile is a local display name. Favorites, last chapter and theme belong to the browser origin, shared by anyone using that browser profile. There is no account authentication or cloud sync. Opening files directly may limit storage across pages. Use a local HTTP server or Pages for consistent persistence.
