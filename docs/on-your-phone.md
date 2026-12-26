# Use it on a real phone

A browser allows the microphone, the camera, the position and push messages only over https. So a phone needs an https address for four parts of Barrow:

| https port | goes to | What |
|---|---|---|
| 6741 | 6720 | Phone app |
| 6742 | 6710 | Console |
| 6743 | 6700 | API |
| 6744 | 6780 | Sign-in |

Barrow listens only on its own computer. An https proxy with your host name must stand in front of it. Two ways:

- A private network such as [Tailscale](https://tailscale.com): `tailscale serve --bg --https=6741 http://127.0.0.1:6720`, and the same for the other three.
- A web server such as Caddy or nginx with a certificate.

Then:

1. Copy `infra/.env.example` to `infra/.env`.
2. Fill in `PUBLIC_HOST` with the host name, and add the two https addresses to `CORS_ORIGINS`.
3. Run `pnpm app`.

**Do this before the first start.** The sign-in service reads the host name only when its database is empty. Later, add the addresses in its own admin page (http://localhost:6780, clients `barrow-phone` and `barrow-console`).

Do not open these ports to the internet with the example passwords. Read [before other people use it](settings.md#before-other-people-use-it).

## Put it on the home screen

Open the phone app in the browser. On Android, open **Me** and press **Add it**. On an iPhone, press Share, then **Add to Home Screen**. iPhones show news with the app closed only after this.
