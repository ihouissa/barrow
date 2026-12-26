# Licences

Barrow itself is under the [MIT licence](LICENSE). These parts come from others.

## In this repository

| Part | Source | Licence |
|---|---|---|
| Inter, in `infra/keycloak/themes/barrow/login/resources/fonts` | [rsms.me/inter](https://rsms.me/inter/) | SIL OFL 1.1, text next to the font |
| IBM Plex Sans Arabic, same folder | [github.com/IBM/plex](https://github.com/IBM/plex) | SIL OFL 1.1, text next to the font |
| Sample photos, `infra/seed/photos` | Our own 3D drawings, made with [three.js](https://threejs.org) by `infra/seed/photo-studio` | MIT, as Barrow |
| Sample voices in English, `infra/seed/voice` | Made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) and its built-in voices | Model: Apache 2.0 |
| Sample voice in Arabic, same folder | Made with [eSpeak NG](https://github.com/espeak-ng/espeak-ng) | Program: GPL 3.0. It is not in this repository |
| Site noise in one sample | Made from random numbers by `infra/seed/voice-studio` | MIT, as Barrow |
| Logo, `packages/ui/assets/brand` | Our own | MIT, as Barrow. Please give a changed version another name |
| Numbers for colour conversion, `packages/ui/scripts` | [OKLab](https://bottosson.github.io/posts/oklab/) by Björn Ottosson; colour blindness by Machado, Oliveira and Fernandes, 2009 | Public domain; published research |

## Installed by `pnpm install`

Most packages are under MIT, Apache 2.0, ISC or BSD licences. Others to know about:

| Part | Licence |
|---|---|
| [Lucide](https://lucide.dev) icons | ISC |
| Inter and IBM Plex Sans Arabic for the apps, from Fontsource | SIL OFL 1.1 |
| libvips, used by `sharp` for photos | LGPL 3.0 |
| `web-push`, `lightningcss` | MPL 2.0 |

`pnpm licenses list` shows all of them.

## Separate programs that Barrow talks to

Docker downloads them. They are not part of Barrow.

| Program | Work | Licence |
|---|---|---|
| PostgreSQL | Database | PostgreSQL licence |
| Keycloak | Sign-in | Apache 2.0 |
| MinIO | Files | AGPL 3.0 |
| ClamAV | Virus check | GPL 2.0 |
| ffmpeg, in the API image | Recordings and videos | LGPL and GPL |
| Caddy | Serves the two apps | Apache 2.0 |
| Mailpit | Catches email while you try Barrow | MIT |
| whisper.cpp, the Whisper models, Silero VAD | Speech to words | MIT |

The speech tests used [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) and [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC 3.0). Neither is in this repository.
