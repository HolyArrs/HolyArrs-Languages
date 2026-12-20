> This guide is now [making languages](making-languages.md). This copy stays for older links.

# Fixing a translation

You can do this in your browser with a free GitHub account.

1. Find the line in [`languages/<code>/<area>.json`](../languages). [Which file is my line in?](#which-file-is-my-line-in) helps.
2. Open the file on GitHub and press the pencil. GitHub makes your own copy to edit.
3. Change only the text on the right of the `:`.
4. Press **Commit changes**, then open a pull request. We start the check if it doesn't start by itself, and we review the change before we merge it.

Your fix ships with the next HolyArrs version. Packs that are already out never change.

Working with a coding assistant? Give it [for-ai-assistants.md](for-ai-assistants.md).

## The rules

- Keep every `{placeholder}` and `<marker>` exactly as English has it. You can move them inside the line.
- Keep names like HolyArrs, Plex, Jellyfin, qBittorrent and SABnzbd as they are.
- Keep a space at the start or end of a line if English has one there.
- Never change or delete a key (the part on the left of the `:`).
- To write a `"` inside the text, write `\"`.
- Use the words in the [glossary](glossary.md) if your language is in it. If it isn't, use the words its files already use.
- Some lines have a version per number, with keys ending in `.one`, `.other` and sometimes `.few` or `.many`. Keep every one English has. If your language needs more forms than that, word the line so the number doesn't matter, such as "Languages: {n}".

## A line that is still in English

Its key is missing from your language's file. Find the line in the English file below, copy it into the file with the same name in your language, and translate the text. Every line except the last one ends with a comma.

## If the check fails

Open **Details** next to the red cross on your pull request. The usual reasons:

- A `{placeholder}` or `<marker>` is missing or changed. The log names the key.
- A comma or a `"` is missing, so the file can't be read. Compare your line with the ones around it.
- A [wording test](how-packs-work.md#what-the-check-looks-for) failed.

Stuck? Say so in the pull request and we'll help.

## Where the English text is

The [English files](https://github.com/HolyArrs/HolyArrs/tree/main/app/frontend/src/lib/core/i18n/messages/en) are in the main HolyArrs repo, with the same file names and keys. Lines for a version still being built are on its [`release/` branch](https://github.com/HolyArrs/HolyArrs/branches/all?query=release%2F).

## Which file is my line in?

Most files are named after the page or part of HolyArrs they belong to: `movies`, `requests`, `downloads`, and a `settings-…` file for each Settings page. These are less obvious:

| File | What's in it |
|---|---|
| `server-lines` | Text that comes from the server: errors, activity, and row titles such as "Friday night drama" |
| `ui` | Buttons, labels and pop-ups shared by many pages |
| `core` | Times such as "5 min ago", greetings, connection errors, and the names of the Settings pages |
| `frame` | The menu, the alert bell and the pop-up messages around every page |
| `discover` | Explore, Search, Calendar, People and the page of each title |
| `mediafiles` | Files, releases, missing items and storage |
| `accounts` | Sign-in, My account, languages and themes |
| `plugins` | The Add-ons page |
| `migrate` | Importing from your old apps |
| `welcome`, `setup` | First-time setup |
| `settings-index` | Settings search |

- The same English text can be in several files ("Save" is in more than 20). Fix the one for the page where you saw it.
- In `settings-index`, the lines ending in `.words` are only search words, such as `appearance light dark automatic`. Write the words people would type in your language, not a word-for-word translation.

## Can't find it, or want a new language?

[Tell us here](https://github.com/HolyArrs/HolyArrs-Languages/issues/new?template=language.yml) and say where you saw the line. A new language needs a change in HolyArrs too, so ask before you translate anything.
