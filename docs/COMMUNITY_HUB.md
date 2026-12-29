# The Community gallery

**Settings → Tools → Open platform → Community** offers looks, profiles and scripts chosen for
Bloom. This is how it works and how to propose yours.

[En español, en corto](#en-español-en-corto)

## How it works

- **It comes with Bloom.** The whole gallery is in
  [`src/settings/CommunityHub.catalog.ts`](../src/settings/CommunityHub.catalog.ts). Opening it
  asks nothing to the network, and nobody finds out what you look at or use.
- **It changes only with a pull request**, reviewed like the rest of the code, and arrives with
  the next version of Bloom.
- **A look** is put on and saved with yours. `Ctrl+Z` undoes it.
- **A profile** is added to your automatic profiles without any rule: it is not used until you
  say when.
- **A script** is never saved in one click. Bloom shows its whole code first, and only then the
  button that saves it in your scripts folder. Saving does not run it, and does not turn the
  scripts on either: that is up to you.

## Propose something

1. Add it to `HUB_ITEMS`, with its `id`, its `author` (the name you want shown) and its
   `license`.
2. Add its name and what it is for to `platform6b.hub.items.<id>` in
   `src/i18n/locales/en.json` and `es.json`.
3. Run `bun test tests/communityHub.test.ts` and `bun run i18n:check`.
4. Open the pull request with a screenshot or, for a script, what it wrote on your PC.

It has to be yours, or have a license that lets it be shared under the GPL-3.0 of Bloom.

### Looks

The same recipe that a `.bloomlook` file has. Choose readable colors: Bloom works out the texts
from your two colors, but a glass that is almost transparent still depends on the wallpaper.

### Profiles

Only settings of how Bloom looks and behaves (`HUB_PROFILE_KEYS`). A profile cannot touch what
warns about the camera or the microphone, what lets something in (scripts, API, agents, live
activities), nor what belongs to one PC, such as its displays.

### Scripts

A `.ps1`, `.py`, `.js` or `.bat` file with its header in the first 20 lines:

```powershell
# @bloom.title {{title}}
# @bloom.keywords words to find it with
# @bloom.mode clipboard
# @bloom.arg1 What it asks for
```

| Header | |
| --- | --- |
| `@bloom.title` | Its name in Search. Without it the file is not a command. In the gallery it is `{{title}}`: Bloom puts there the name in the language of each person |
| `@bloom.keywords` | Other words it is found with, separated by spaces, or by commas if some have more than one word |
| `@bloom.mode` | What is done with what it writes: `silent` nothing, `toast` shows it (the default), `clipboard` copies it |
| `@bloom.arg1` | Only if it needs something: what is typed after its name arrives as its first argument |

Bloom stops a script that takes longer than 30 seconds. To write the ones of the gallery in
PowerShell, think of Windows PowerShell 5.1, which is the one everybody has.

What a script of the gallery cannot do:

- Use the network, or bring code from anywhere.
- Run text as code, or hide what it does: no `Invoke-Expression`, Base64, or characters that are
  not seen.
- Delete or change files, the registry or the settings of Windows.
- Ask for administrator rights or start other programs.

It should fit on one screen and be understood by reading it once. The test refuses the obvious
cases, but **it is not what makes a script safe: whoever reviews reads every line.**

## Found something wrong?

Open an issue with the `id`. Something harmful is taken out of the catalog in the next version;
what was already saved stays in your scripts folder until you delete it.

## En español, en corto

La galería viene adentro de Bloom y solo cambia con un pull request revisado: abrirla no usa
internet. Para proponer algo, sumalo a `HUB_ITEMS`, poné su nombre y su descripción en `en.json` y
`es.json`, corré `bun test tests/communityHub.test.ts` y abrí el pull request.

Los scripts muestran siempre su código completo antes de guardarse, y guardarlos no los ejecuta.
No pueden usar la red, borrar ni cambiar archivos, pedir permisos de administrador ni esconder lo
que hacen.
