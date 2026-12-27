<p align="center"><img src="docs/brand/barrow.svg" width="112" height="112" alt="Barrow icon: a wheelbarrow on a green tile"></p>

<h1 align="center">Barrow</h1>

<p align="center"><b>The building site, in your pocket.</b></p>

<p align="center">Press one button and say what you see. Barrow keeps the recording, writes down the words, and shows them to the people who need to know. It runs on your own computer or server.</p>

<p align="center">
  <img alt="status: in development" src="https://img.shields.io/badge/status-in%20development-118054?style=flat-square">
  <img alt="runs on: your own server" src="https://img.shields.io/badge/runs%20on-your%20own%20server-118054?style=flat-square">
  <img alt="phone: works without signal" src="https://img.shields.io/badge/phone-works%20without%20signal-118054?style=flat-square">
  <img alt="cloud account: not needed" src="https://img.shields.io/badge/cloud%20account-not%20needed-118054?style=flat-square">
  <img alt="licence: MIT" src="https://img.shields.io/badge/licence-MIT-118054?style=flat-square">
</p>

<p align="center"><a href="https://github.com/ihouissa/all-hands-build"><img src="docs/brand/allhandsbuild.svg" width="18" height="18" align="center" alt=""></a> Part of <a href="https://github.com/ihouissa/all-hands-build"><b>All Hands Build</b></a>: open-source construction software, built together.</p>

<p align="center"><a href="#a-tour">A tour</a> · <a href="#start-it">Start it</a> · <a href="#build-it-with-us">Build it with us</a> · <a href="#what-it-cannot-do-yet">Limits</a> · <a href="#how-it-works">How it works</a></p>

<p align="center"><img src="docs/screenshots/08-console-today.png" alt="The day on the console: what is on, the latest notes and the open issues"></p>

<p align="center"><sub><b>The day on site, seen from the office:</b> what is on, what people said, and what is still open.</sub></p>

> [!NOTE]
> **Barrow is for everybody on site.** Carpenters, scaffolders, electricians, supervisors, and the people in the office who support them. You do not need to write code to help. [Come and say hello](https://github.com/ihouissa/barrow/discussions).

## What it does

- **Speak a note.** Press one button and talk. Barrow keeps the recording and writes down the words, on your own server.
- **Add evidence.** Photos, videos, PDF, Word and Excel files, right away or on a later day.
- **Report an issue.** Somebody owns it, and it closes only with a record of what was done.
- **Send site news** and see who has read it: crane lifts, pours, closed roads.
- **Talk with other companies** on the same site in one chat, while their notes and issues stay private.
- **Send notes to a quote.** Save chosen notes with their photos as one file, and open it in [Sitehand](https://github.com/ihouissa/sitehand).
- **Work without signal.** Notes and issues are saved on the phone and go out later.
- **Keep a change log** that nobody can edit without a trace.

## A tour

<table>
  <tr>
    <td width="25%" valign="top"><img src="docs/screenshots/02-phone-speak.png" alt="Speak a note"><br><b>Speak a note.</b> One button. Then talk.</td>
    <td width="25%" valign="top"><img src="docs/screenshots/03-phone-issues.png" alt="Report an issue"><br><b>Report an issue.</b> Somebody owns it until it is fixed.</td>
    <td width="25%" valign="top"><img src="docs/screenshots/05-phone-news.png" alt="Site news"><br><b>Site news.</b> See who has read it.</td>
    <td width="25%" valign="top"><img src="docs/screenshots/06-phone-chat.png" alt="Chat"><br><b>Chat.</b> Across companies, on one site.</td>
  </tr>
</table>

Everything in the pictures is made up: people, companies, sites and prices.

## Status

In development. Everything under "What it does" works, and automatic tests cover it. Barrow has been tried on a computer with made-up companies, not yet on a real site or on many kinds of phone. Do not depend on it for safety or for records that you must keep.

## Start it

You need [Node](https://nodejs.org) 22 or newer, [pnpm](https://pnpm.io) 11 and [Docker](https://docs.docker.com/get-docker/) with Compose. Allow about 5 GB of free memory and 10 GB of disk space.

```bash
pnpm install
pnpm app        # builds and starts everything
pnpm db:seed    # made-up companies, people and four weeks of site life
```

The first start downloads a lot, also the speech models (about 1 GB). It can take a while.

1. Open the phone app: **http://localhost:6720**. Press **Sign in**. Email `worker@barrow.test`, password `Barrow-Site-1!`. This is Joe, a carpenter. Press **Speak a note**.
2. Open the console in another browser or a private window: **http://localhost:6710**. Email `manager@barrow.test`, the same password. This is Ruth, the site manager. Joe's note is on the first page.

`pnpm infra:down` stops everything and keeps the data.

### More sample people

They all have the password `Barrow-Site-1!`.

| Email | Who | Try |
|---|---|---|
| `supervisor@barrow.test` | Dev, supervisor | Both apps: send news, close issues |
| `electrician@barrow.test` | Priya, runs Ohmfield Electrical and visits the builder's site | Phone: change between the two companies |
| `scaffolder@barrow.test` | Callum, runs Tallgate Scaffolding | Chat across companies |
| `pending@barrow.test` | Nadia, waiting to be let in | Phone: the waiting screen |
| `platform@barrow.test` | Pat, runs this copy of Barrow | Console: companies. Asks you to set up an authenticator app. |

To test without a password, put `SAMPLE_SIGN_IN=on` in a file `infra/.env` and run `pnpm app` again. Both apps then open as Ruth. Sign out to choose another person with one tap.

## Build it with us
Barrow is free and open source, and it is at an early stage. It gets better with help from people on site and people in the site office. **You do not need to write code.**

- **Tell us how you work.** [Share an idea](https://github.com/ihouissa/barrow/issues/new/choose), or talk about it in [Discussions](https://github.com/ihouissa/barrow/discussions).
- **Report what goes wrong.** A short [bug report](https://github.com/ihouissa/barrow/issues/new/choose) with a picture is a real help.
- **Improve the words.** Clearer guides and translations are as welcome as code.
- **Write code.** [CONTRIBUTING.md](CONTRIBUTING.md) shows how to set up, test and propose a change.

Good places to start:

- Try it on **your own phone** and tell us what is hard to read, reach or understand.
- Put the buttons and menus in your language. All the words are in `packages/shared/src`.
- Make older notes readable without signal.

New here, or not sure? Ask. Simple questions are welcome, and we follow a short [code of conduct](CODE_OF_CONDUCT.md).

## What it cannot do yet

- The buttons and menus are only in English. Notes can be in any language, and Arabic runs from right to left.
- The computer makes mistakes when it writes down speech: about 6 words in 100 in clear English, about 16 in Arabic, in a small test. The recording always stays, and people can correct the words.
- Without signal you can write, but not read older notes.
- It does not translate or read drawings. The only way to other software is a file with notes for Sitehand.

**Before other people use it:** this setup is for trying Barrow on your own computer. Its passwords are public examples. Read [settings](docs/settings.md#before-other-people-use-it) and [security](SECURITY.md) first.

**Safety:** Barrow passes on what people say. It does not check that a site is safe, and it does not call for help. In an emergency, call the emergency number.

## How to

- [Speak or write a note, and add evidence](docs/notes.md)
- [Report an issue and close it](docs/issues.md)
- [Send site news and see who has read it](docs/news.md)
- [Chat with other companies](docs/chat.md)
- [Let people in, and set up sites](docs/people-and-sites.md)
- [Use it on a real phone](docs/on-your-phone.md)
- [Settings](docs/settings.md)

## How it works

Two web apps, one API, and a database that itself keeps companies apart. Sign-in, files, virus checks and speech each have their own service, and everything runs on your own computer or server. No account, no cloud service and no payment is needed. More in [how it works](docs/how-it-works.md) and [design](DESIGN.md).

```
apps/api          API, database changes, sample data
apps/phone        phone app, installed from the browser
apps/console      console for the office
packages/ui       design values and shared parts
packages/shared   words, permissions and data shapes that all three use
infra             Docker files, sign-in, speech service, sample people, photos and voices
```

## All Hands Build

[All Hands Build](https://github.com/ihouissa/all-hands-build) is a family of six open-source apps for people who build things. They share one look, and each works alone.

<table>
  <tr>
    <td width="33%" align="center" valign="top"><img src="docs/brand/unclash.svg" width="56" height="56" alt=""><br><a href="https://github.com/ihouissa/unclash"><b>Unclash</b></a><br>Finds where the trades of a building clash, and helps you decide what to do</td>
    <td width="33%" align="center" valign="top"><img src="docs/brand/barrow.svg" width="56" height="56" alt=""><br><b>Barrow</b><br>Notes, issues, news and chat for a building site</td>
    <td width="33%" align="center" valign="top"><img src="docs/brand/yardwright.svg" width="56" height="56" alt=""><br><a href="https://github.com/ihouissa/yardwright"><b>Yardwright</b></a><br>Plans the work of a boatyard</td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top"><img src="docs/brand/vouch.svg" width="56" height="56" alt=""><br><a href="https://github.com/ihouissa/vouch"><b>Vouch</b></a><br>Shows what a building change does to drawings, quantities, cost and dates</td>
    <td width="33%" align="center" valign="top"><img src="docs/brand/sitehand.svg" width="56" height="56" alt=""><br><a href="https://github.com/ihouissa/sitehand"><b>Sitehand</b></a><br>From the first visit to the last payment, for small trade businesses</td>
    <td width="33%" align="center" valign="top"><img src="docs/brand/goodrepair.svg" width="56" height="56" alt=""><br><a href="https://github.com/ihouissa/goodrepair"><b>Goodrepair</b></a><br>Every room, its condition and its history, in one place</td>
  </tr>
</table>

## Contributing, licence and credits

[How to contribute](CONTRIBUTING.md). [What changed](CHANGELOG.md). Barrow is under the [MIT licence](LICENSE). Fonts, icons, sample media and the services have their own licences: see [LICENCES.md](LICENCES.md).

All companies and people in Barrow are made up. The sample photos are drawn by a computer, and the sample voices are computer voices.

Started by [Ibrahim Houissa](https://github.com/ihouissa). Everybody who helps is welcome.
