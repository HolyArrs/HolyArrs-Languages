# HolyArrs Languages: published record

This branch is written only by the publish workflow (`.github/workflows/publish.yml` on [`main`](https://github.com/HolyArrs/HolyArrs-Languages)). No workflow commits to `main`.

`state/lists.json` is the record of the live signed language list: its counter and sha256, written after every upload. The next run stops before it signs if the live list doesn't match it, so never edit it by hand.
