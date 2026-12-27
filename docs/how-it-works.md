# How it works

```mermaid
flowchart LR
  phone[Phone app] --> api[API]
  console[Console] --> api
  phone --> signin[Sign-in: Keycloak]
  console --> signin
  api --> db[(Postgres: notes, issues, news, chat, change log)]
  api --> files[(MinIO: photos, recordings, files, copies of the log)]
  api --> virus[ClamAV: virus check]
  api --> speech[Whisper: writes down speech]
  api --> mail[Email. While you try Barrow, Mailpit catches it]
```

## Companies cannot see each other

Every table has Postgres row-level security, and the API uses a database role that cannot switch it off. Each request runs in one transaction that first states the company, person and role; the rules in `apps/api/migrations/0001_init.sql` do the rest. If a query forgets its filter, it returns nothing instead of somebody else's data. `isolation.test.ts`, `notes.test.ts` and `attacker.test.ts` try to break this.

The one exception is **site chat**. A company sees a chat only after its own manager joins, and leaving ends access at once.

## Who can do what

| | Subcontractor | Worker | Supervisor | Site manager |
|---|---|---|---|---|
| Notes on their sites | read, add | read, add | read, add | all sites, remove any |
| "Crew only" notes | no | yes | yes | yes |
| Save notes as a file | own | own | all that they see | all |
| Issues | own and assigned | own and assigned | all on their sites | all, remove |
| Close an issue | if they own it | if they own it | yes | yes |
| Site news | read | read | send, see who read it | also approve |
| Site chat | yes | yes | also share an issue | also start, join, take down |
| People, sites, settings, change log | no | no | add places | yes |

"Subcontractor" is a role inside the builder's company, for a visitor. A subcontractor's own company is a separate company in Barrow with its own notes and issues. One person can be both; the site picker switches between them.

A person joins one site at a time, and a site manager approves each request.

## Notes and issues

- A note belongs to one site and one day, and optionally to a place. It needs words, a photo or a recording.
- A note can become one issue. Words, place, photos and the recording are copied; the writer stays the reporter.
- An issue cannot be closed without saying what was done, in words or in a recording.

## Notes as a file for another app

`POST /v1/notes/file` gives one JSON file with the chosen notes and their photos. [The format](../apps/api/src/family/notes.md) is shared by the All Hands Build apps, and so are its test cases. The server makes the file, not the phone, so the rules hold for everybody:

- The database rules decide which notes the person can see. One note that they may not take stops the whole file.
- Photos are made smaller, 2000 pixels at most. The file holds no position, video or document, and the sound only when the person asks for it.
- Each note gets its own line in the change log, before the file goes out. The line never holds the words.

## Photos

Each photo is checked for viruses, then drawn again as a new file. That removes camera details and GPS position. The apps get links that work for 15 minutes and only for that photo.

## Voice notes

1. The phone saves the sound every second while you speak. A call, a locked screen or a closed app loses at most the last second; the next start turns what is left into a note.
2. After Stop the note is saved. The recording is sent before the photos.
3. The API checks what the file really is, its size (10 MB) and length (3 minutes), and scans it for viruses. ffmpeg makes a new MP3 that every browser plays, without any hidden details.
4. The recording waits in the `recordings` table, which is also the queue. One is written down at a time. If the speech service is away or fails, Barrow tries again after 15 seconds, 1 minute, 5 minutes and 30 minutes, also after a restart.
5. Open apps show the words when they are ready.

Words keep the language that was spoken; nothing is translated. The apps say "Written by the computer" until a person corrects them, and then who did. The sound itself never changes. Search finds the words, and the change log records an edit but not the words.

A recording is as private as its note or issue: same database rules, same 15 minute links, removed together.

**Silence and noise.** Whisper can invent sentences when nobody speaks. A voice detector (Silero) cuts out everything that is not speech first, and known made-up answers such as "Thanks for watching" are dropped when they are the whole answer. Then the note says that no words were heard.

### Which model

Measured on 4 cores of a desktop computer without its graphics card, while other work was running. 10 real people per row, about 10 seconds each; 7 clips where nobody speaks. It is a small test: read the numbers as a guide.

| | `accurate` (default) | `fast` |
|---|---|---|
| Model | large-v3-turbo, q8_0 | small, q8_0 |
| Wrong words, clear English | 5.6 % | 9.8 % |
| Wrong words, some building noise (10 dB) | 7.0 % | 9.8 % |
| Wrong words, loud building noise (5 dB) | 7.4 % | 14.9 % |
| Wrong words, Arabic | 15.9 % | 31.3 % |
| Words invented when nobody speaks | 0 | 0 |
| Time for a 10 second clip | 14 to 15 s | 6 to 9 s |

`accurate` is the default because it makes about half the mistakes, and people do not wait for the words: the note is already saved. In the app, the words of a 15 second note came 15 and 18 seconds after Stop.

A third, very small model (base, q8_0) only names the language, so that the main model has to listen once. English also gets a one-line example of good writing, because Whisper sometimes forgets capitals and full stops.

The Arabic test is formal, read speech. Dialects will have more mistakes.

Measure it yourself with `infra/voice/measure/measure.py`. The speech came from [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) and the noise from [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC 3.0). Neither is part of this project.

## Photos, videos and files on a note

A note is saved first. Then the person who wrote it can add evidence, right away or on any later day: up to 5 photos, and up to 5 videos and documents.

| | Photo | Video | Document |
|---|---|---|---|
| Formats | JPEG, PNG, WebP | What phones record: MP4, MOV, WebM | PDF, Word, Excel. No macros. |
| Limit | 10 MB | 90 MB, 3 minutes | 90 MB |
| What the server does | Virus check, then a new image without position or camera details | Virus check, then a new MP4 without position or phone name. HEVC from an iPhone becomes H.264, so every browser plays it. | Virus check. The file stays as it is, so the name of its author stays in it. It always downloads and never opens inside Barrow. |

- Whoever sees the note sees what is on it. When a note becomes an issue, the issue gets its own copies.
- Everything goes through the queue on the phone, so it works without signal. Videos and documents have their own line: a big one never holds up a note.
- Links are signed and work for one hour, long enough to watch a video to the end.

## No signal

The phone app saves a note or issue on the phone first, then sends it. Each has an id made on the phone, so sending twice never makes two. The recording and photos follow one by one and continue where they stopped.

## News

News reaches open apps at once, closed apps as a push message (which holds only an id, never the words), and urgent news also by email. "Read" means the person pressed the button.

## Change log

Every change adds a line that nobody can edit or delete. Each line holds a fingerprint of the one before it, so a missing or changed line shows. Once a day the new lines are copied to storage that refuses deletion for a year (`AUDIT_RETENTION_DAYS`). The log names people and items, never the words of a note.

## Sign-in

Keycloak, authorization code with PKCE. Site managers and platform admins must use an authenticator app as well. The sample managers skip this so that you can look around. Several tries at the same moment lock an account for a short time; the sign-in page says so, with the same words for a wrong password, so that nobody can find out which accounts exist.
