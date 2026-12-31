# hoshi-extensions

Community extensions for [Hoshi](https://github.com/Abenezer-Fekadu/Hoshi), the AniList client that plays anime and opens manga.

## Install in Hoshi

1. In the app, go to **Extensions → Add repository**
2. Enter: `https://raw.githubusercontent.com/Abenezer-Fekadu/hoshi-extensions/main/extensions/index.json`
3. Install the extensions you want

## Labels

An extension can say how well it works. Hoshi 0.19.1 and newer show that as a label in the list, on
the page of the extension and next to the titles that use it. Older versions ignore it.

Add it to `extensions/sources/<id>/manifest.json`:

```json
"status": "broken",
"statusNote": "You can look up titles and episodes, but no video plays."
```

| `status` | Label | Use it when |
| --- | --- | --- |
| leave it out | none | Everything works |
| `"outdated"` | Outdated | The site changed, and some things fail until the next version |
| `"broken"` | Not working | What people install it for does not work, such as playing or reading |
| `"obsolete"` | Obsolete | It will not be fixed: the site is gone, or nobody works on it any more |

- **`statusNote`** says in one short sentence what does not work, for the people who use it. Without
  it, Hoshi shows a general sentence.
- **`version` stays the same** when only the label changes. Hoshi reads the label from this
  repository, so everybody sees it without an update.
- **When it works again**, remove both lines and raise `version`. Those who have the old version then
  see "Needs update".
- **To retire an extension**, mark it `"obsolete"` for a while before you delete it, so that people
  can read why.

Hoshi adds these by itself, so never write them in a manifest:

| Label | When |
| --- | --- |
| Needs update | This repository has a higher `version` that works |
| Needs newer Hoshi | It was made for another version of the app |
| Obsolete | It is installed, but this repository no longer has it |

Then rebuild `index.json`, which is what the app reads. With
[Hoshi](https://github.com/Abenezer-Fekadu/Hoshi) cloned next to this folder, and `flutter pub get`
run in it once, run this from here:

```bash
dart ../Hoshi/tools/extension_cli/bin/build_index.dart
```

Commit `extensions/index.json` together with the manifest.

## Writing your own

See [Hoshi's extension docs](https://github.com/Abenezer-Fekadu/Hoshi/blob/main/docs/writing-extensions.md).