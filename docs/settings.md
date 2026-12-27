# Settings

On your own computer Barrow needs no settings. To change something, copy `infra/.env.example` to `infra/.env`, fill in the lines you need, and run `pnpm app`. An empty line means the standard value.

## Before other people use it

The standard passwords are in this repository, so everybody can read them. When the API starts, it names every one that you did not change (`docker compose -p barrow logs api`).

Do this **before the first start**. The databases and the sign-in service take their passwords only when they are empty.

1. Give all seven a value of your own, for example from `openssl rand -hex 24`:

   | Setting | Protects | Public example |
   |---|---|---|
   | `DB_OWNER_PASSWORD` | The database, all data | `barrow_owner_dev` |
   | `DB_APP_PASSWORD` | The database as the API uses it | `barrow_app_dev` |
   | `KEYCLOAK_DB_PASSWORD` | The database of the sign-in service | `keycloak_dev` |
   | `S3_SECRET_KEY` | Photos, recordings, files, copies of the change log | `barrow_minio_dev` |
   | `KEYCLOAK_ADMIN_CLIENT_SECRET` | How the API changes accounts | `barrow-api-dev-secret` |
   | `KEYCLOAK_ADMIN_PASSWORD` | The admin page of the sign-in service, user `admin` | `admin` |
   | `SIGNING_SECRET` | Links to photos, files and recordings | `dev-only-signing-secret-change-me` |

2. Do not run `pnpm db:seed`, and leave `SAMPLE_SIGN_IN` empty.
3. Remove the sample people. `infra/keycloak/generate-realm.mjs` gives every person in `infra/seed/people.json` an account with the public password `Barrow-Site-1!`. After the first start, open http://localhost:6780, realm `barrow`, and delete all of them.
4. In the same place, delete the client `barrow-dev-direct`. It is only for tests and skips the authenticator app.
5. Run Keycloak in production mode with https. This setup uses `start-dev`. See the [Keycloak guide](https://www.keycloak.org/server/configuration-production).
6. Use a real mail server. This setup catches all email in Mailpit (http://localhost:6726) and sends nothing.
7. Make backups of the Docker volumes, and try to restore one.

**This is not finished work.** There is no ready production setup yet, and nobody has tested one. Step 3 also removes the platform admin, so you must make a new person for that by hand. See [security](../SECURITY.md).

## All settings in `infra/.env`

| Setting | Standard | Meaning |
|---|---|---|
| The seven passwords | public examples | See above |
| `PUBLIC_HOST` | empty | Host name for https, see [use it on a real phone](on-your-phone.md) |
| `CORS_ORIGINS` | localhost | Addresses of the two apps that may call the API, with commas |
| `VOICE_MODEL` | `accurate` | `fast` is for a small server: quicker, with more wrong words, above all in Arabic. [Measurements](how-it-works.md#which-model) |
| `VOICE_CPUS` | `4` | How many processor cores speech may use |
| `SAMPLE_SIGN_IN` | empty | `on`: for testing only. The apps open as the sample site manager without a password. Sign out to choose another sample person with one tap |

The API has more settings, for example another mail server or file store: `apps/api/src/config.ts`. In Docker, add them under `api`, `environment` in `infra/docker-compose.yml`.

## Ports

All are open only on this computer (127.0.0.1).

| Port | What |
|---|---|
| 6700 | API, with a reference at `/docs` |
| 6710, 6720 | Console, phone app |
| 6725, 6726 | Mailpit: mail in, web page |
| 6732 | Postgres |
| 6733 | ClamAV |
| 6735, 6736 | Speech |
| 6780 | Sign-in (Keycloak) |
| 6790, 6791 | File store (MinIO): files, web page |
