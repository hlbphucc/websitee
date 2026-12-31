# Readora

Open index.html after extracting the archive. For GitHub Pages, place the contents of Readora at the publishing root. Keep the relative folder layout. External artwork requires internet access.

## Updating the library

Upload public images in Cloudinary under **readora/frieren/4-20** for
Frieren chapter 4 with 20 pages. Replace frieren with any slug in chapters/.
Name pages 001.jpg, 002.jpg through 020.jpg. PNG, JPEG, WebP and AVIF are
supported. Use a separate folder per chapter. Missing or duplicate numbers
block publication. Existing chapters are never overwritten.

Readora 30-minute timer runs on GitHub. The readora-chapter-timer environment
must have a 29-minute wait timer. Each tick aligns to its deadline, queues
one successor with the built-in GitHub token and calls the chapter importer.
The automated ticks appear as workflow_dispatch by github-actions[bot].
Check the sync job start times, not the run creation times. GitHub queue
delays can shift these times. A push to timer.yml or the backup cron at
minutes 24 and 54 starts the timer if it is missing. To stop it, disable
timer.yml and cancel any waiting tick. Do not remove the wait timer.
Set the repository Actions secret CLOUDINARY_URL using the Cloudinary
environment URL for dnc8kvt6m. Never commit it. To sync immediately, open
Actions → Readora chapter sync → Run workflow on main, leaving check_only off.
The workflow commits new chapters and catalog.js and requests a Pages build.
Refresh after deployment.

Edit chapters/<slug>.json or copy an existing file with a new lowercase slug. Use a title, cover URL, and chapters array. Set isNew to true for the Mới shelf. Each chapter needs a unique positive integer id, name and an ordered images array. Keep IDs stable for bookmarks. Use HTTPS URLs or paths relative to index.html.

Run `python build.py` from this folder after changing JSON or adding local images. Commit the regenerated catalog.js with the source data. No server or build step is needed to read the supplied version.

Frieren, Hunter × Hunter, Ichi and Komi use Cloudinary for all chapter pages and covers. Four other catalog titles have covers only. Remote images are checked at display time and failed pages offer a retry button.

The profile is a local display name. Favorites, last chapter and theme belong to the browser origin, shared by anyone using that browser profile. There is no account authentication or cloud sync. Opening files directly may limit storage across pages. Use a local HTTP server or Pages for consistent persistence.
