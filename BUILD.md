# Updating the profile

Edit `profile/config.json` to change the displayed details, accent, projects or links. Replace `profile/avatar.jpg` only when changing the portrait. Do not edit generated SVGs in `cards/` or the generated `README.md` by hand.

Run `node build.mjs --sample` with Node.js 22 or later to build offline. No package installation is needed. The activity, language and streak cards are marked SAMPLE DATA. `node build.mjs --live` requests real public data and does not fall back to sample numbers on an error. The Actions workflow runs this command with the built-in `GITHUB_TOKEN`, and pushes changed output to `main`.

GitHub Search supplies public commits, PRs and issues for the rolling year; public owned repositories and their received stars are current totals. The language grid represents source bytes reported by GitHub for public, non-fork repositories, excluding the profile repository. The rolling-year calendar uses the official GraphQL API when available, otherwise it reads the first-party public contribution calendar. The calendar can show anonymous private contribution counts if enabled in GitHub. Private repository data and private activity details are never used. If a source is incomplete or unavailable, the build fails rather than replacing real figures with sample data.

The portrait decoder is bundled locally (jpeg-js 0.4.4, see `lib/jpeg-license.txt`). The brand icon paths are from Simple Icons 11.15.0 (see `lib/icons-license.txt`), except the Java icon from Devicon 2.17.0 (see `lib/java-icon-license.txt`); each brand mark belongs to its owner. SQL has a generic database mark.
