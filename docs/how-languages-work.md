# How languages work

For developers and maintainers. To fix a line, you only need [fixing a translation](making-languages.md).

## From this repo to a server

1. **English lives in the main repo.** `app/frontend/src/lib/core/i18n/messages/en/` in [HolyArrs/HolyArrs](https://github.com/HolyArrs/HolyArrs) has every key. This repo has the same files for every other language.
2. **Our check** compares each language with English on every pull request and every push to `main`.
3. **The Publish workflow** builds one pack per language for one HolyArrs version. The build job has no secrets.
4. **A second job signs and uploads.** Packs go up first. The signed list that names them, [languages.json](https://api.holyarrs.com/addons/languages/languages.json), goes last.
5. **HolyArrs** downloads the pack for its own version, or the newest older one if that isn't out yet. It checks the signature and the fingerprint before it uses it. HolyArrs 1.4.0 is the first version that trusts this repo's key.

A published pack never changes. A fix reaches people with the next HolyArrs version.

A line that isn't translated shows in English. In Latin American Spanish (`es-419`) it shows the Spanish line first, and in Norwegian Nynorsk (`nn`) the Bokmål line.

## What the check looks for

| Check | If it fails |
|---|---|
| Every `{placeholder}` and `<marker>` matches English | The pull request fails |
| The wording tests in `.github/scripts/wording.test.mjs`: Serbian stays in Cyrillic, button names match the buttons, and similar | The pull request fails |
| The tests for the signing script | The pull request fails |
| The language list and count in the README match `languages/` | The pull request fails |
| A line isn't translated yet, or English no longer has it | It is listed in the log, and the check passes |

English comes from the newest `release/X.Y.Z` branch of HolyArrs, or from `main` if there isn't one.

## Run the checks yourself

You need Git, Bash, Node.js 24 and Python 3.12. On Windows, use Git Bash.

Use a fresh copy of HolyArrs for this. `build.sh` deletes and replaces the language folders inside it.

```sh
git clone https://github.com/HolyArrs/HolyArrs-Languages.git
cd HolyArrs-Languages
git clone --depth 1 https://github.com/HolyArrs/HolyArrs.git ../holyarrs-check
npm ci --ignore-scripts --prefix ../holyarrs-check/app/frontend

# Placeholders and markers, then a test build of every pack
bash .github/scripts/build.sh ../holyarrs-check 0.0.0 allow-missing

# Wording
HOLYARRS_APP=../holyarrs-check node --test .github/scripts/wording.test.mjs

# The language table in the README
node .github/scripts/readme_table.mjs --check
```

For a version still being built, add `--branch release/X.Y.Z` to the second `git clone`.

If you change `languages.py`, run its tests too:

```sh
python -m pip install "cryptography==44.0.2"
python .github/scripts/languages_test.py
```

## Add a language

HolyArrs has its own list of languages, so a new one starts there: `LanguageCodes` in `app/backend/internal/plugins/languages.go`, and the list in `app/frontend/src/lib/core/i18n/i18n.svelte.ts`. The server also keeps the code in `internal/accounts/routes_profile.go`, `internal/metadata/title_text.go` and `cmd/holyarrs/keymissing_words.go`, and the start page in `app/frontend/src/app.html`. [Ask first](https://github.com/HolyArrs/HolyArrs-Languages/issues/new?template=language.yml). Once HolyArrs knows the language:

1. Add `languages/<code>/` with the same files as the others. The code is lowercase: `pt-br`, not `pt-BR`.
2. If the code has a region, add it to `tag` at the top of `.github/scripts/readme_table.mjs`.
3. Run `node .github/scripts/readme_table.mjs` to update the list and the count in the README. The pictures of the list are drawn separately; a maintainer redraws them.

## Publish packs (maintainers)

Packs for a version must be out before that HolyArrs version is released. Run **HolyArrs Languages - Publish** from the Actions tab, on `main`:

| Input | What to put |
|---|---|
| `version` | The HolyArrs version, such as `1.4.0`. Use `resign` only after a key change |
| `app_ref` | The release tag, such as `1.4.0`, or a full commit on `main` or a release branch. It must be the source of `version`: the workflow doesn't compare the two |
| `dry_run` | On by default. It builds, signs and checks, and uploads nothing. Turn it off to publish |
| `allow_missing` | Publish even if some lines aren't translated, or if English no longer has them. Without it, the build fails |
| `replace_unreleased` | Type the same version as `version` to replace its packs. Works only until HolyArrs releases that version |
| `live_url` | Leave it as it is |

After an upload, the workflow reads the live list back and writes the record, `state/lists.json`, to the [`published` branch](https://github.com/HolyArrs/HolyArrs-Languages/tree/published). Next to it goes `site.json`, the list that [holyarrs.com/add-ons/languages](https://holyarrs.com/add-ons/languages/) shows, so a new language appears there on its own a few minutes later. The workflow never commits to `main`, which only changes through pull requests. The next run stops before it signs if the live list doesn't match that record, so never edit it by hand. A run also stops if every pack is already listed, because there is nothing to sign.

## What's in `.github`

| File | What it does |
|---|---|
| `workflows/check.yml` | The check on every pull request |
| `workflows/publish.yml` | Builds, signs and uploads the packs |
| `scripts/build.sh` | Puts `languages/` into a HolyArrs copy, checks it and builds the packs |
| `scripts/languages.py` | Signs the list. Its tests are in `languages_test.py` |
| `scripts/live.sh` | Downloads, uploads and checks the live files |
| `scripts/site_list.mjs`, `scripts/flags.mjs` | Make the list for the website, with a small flag for each language |
| `page/` | Puts that list on the languages page of holyarrs.com |
| `scripts/readme_table.mjs` | Writes the language list in the README: the pictures, the count and the table |
| `scripts/wording.test.mjs` | Wording tests |
| `keys/main.pub` | The public key the language list is signed with |
| `keys/plugin.pub` | The HolyArrs-Plugins public key. It checks the shared blocklist, and a language list signed before this repo had its own key |
| `keys/previous.pub` | The key before the last change. Only `resign` uses it |

The private key is never in this repo. Only the `language-signing` environment has it.
