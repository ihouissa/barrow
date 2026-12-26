# Contributing

You can help without code: tell us how you work, report a fault, improve a guide or translate. [Start a discussion](https://github.com/ihouissa/barrow/discussions) or [open an issue](https://github.com/ihouissa/barrow/issues/new/choose). The [README](README.md#build-it-with-us) lists good places to start, and we follow a short [code of conduct](CODE_OF_CONDUCT.md).

The rest of this page is for people who want to change the code.

Thank you for helping. Small, clear changes are best. For something large, open an issue first and say what problem it solves on a site.

## Set up

You need Node 22 or newer, pnpm 11, Docker with Compose, and `ffmpeg`.

```bash
pnpm install
pnpm infra        # database, sign-in, files, virus check, mail and speech
pnpm db:migrate
pnpm db:seed
pnpm dev          # the API; starts again when you change something
pnpm dev:phone    # in a second terminal: http://localhost:6720
pnpm dev:console  # in a third one: http://localhost:6710
```

If `pnpm app` ran before, stop its copies of the API and the web apps first, because they use the same ports: `docker compose -p barrow stop api web`.

## Tests

```bash
pnpm verify       # types, lint, all tests, design values, contrast
```

| Only | Command | Needs |
|---|---|---|
| Shared parts, phone, console | `pnpm test:ui`, `pnpm test:phone`, `pnpm test:console` | nothing |
| API | `pnpm test:api` | `pnpm infra` and `ffmpeg` |

The API tests use the real Postgres, MinIO, ClamAV, Mailpit and Keycloak. Each file gets its own copy of the database, and your own data stays as it is. The tests expect the example passwords, so do not run them on a copy with your own passwords in `infra/.env`. GitHub runs the same tests on each change.

## Where things are

| Folder | What |
|---|---|
| `apps/api/src/routes` | One file for each part: notes, issues, news, chat |
| `apps/api/migrations` | Database changes. Never edit an old file; add a new one |
| `apps/phone/src/screens`, `apps/console/src/pages` | One file for each screen |
| `packages/shared/src` | Words, permissions and data shapes. Change a label here, and it changes everywhere |
| `packages/ui` | Shared parts. The design values are in `tokens/barrow.tokens.json`; run `pnpm tokens` after a change |

[How it works](docs/how-it-works.md) explains the ideas. Read [DESIGN.md](DESIGN.md) before you change a screen.

## Rules for a change

1. A new table needs row-level security, and a test that another company cannot read it.
2. A change that people can see needs a test, and must work in light and dark, with a keyboard, and at 390 px wide.
3. Texts on screen: short sentences, common words, no idioms.
4. No service that needs an account or money.
5. No real names of people, companies or sites in code, tests or pictures.

## Propose it

Make a branch, commit, run `pnpm verify`, and open a pull request. Say what changes for the person who uses Barrow, and what you did not test. By sending it, you agree that it is under the MIT licence.
