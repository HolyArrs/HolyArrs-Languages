# Security

## Reporting a harmful language pack or a key leak

Please report it privately through [GitHub security advisories](https://github.com/HolyArrs/HolyArrs/security/advisories/new) on the main HolyArrs repo, not in a public issue.

Tell us the language code, the HolyArrs version and, if you have it, the sha256 of the pack. If you think the signing key has leaked, say so in the title.

## What's covered

- The signed list: `languages.json`, and the shared blocklist it is checked against.
- The language packs on api.holyarrs.com/addons/languages.
- The workflows that check, sign and publish them.

## What happens next

We block a confirmed harmful pack. HolyArrs refuses to install it at its next check of the list.

If the signing key leaks, we re-sign the list with a new key, and the new public key ships in the next HolyArrs release.
