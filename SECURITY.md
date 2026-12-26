# Security

## Report a problem

Please do not open a public issue. On GitHub, open the **Security** tab of this repository and press **Report a vulnerability**. Only the maintainers can read it. Say what you did, what happened, and which version you used.

Barrow is made by one person in spare time. There is no fixed answer time and no reward.

## Which versions

Only the newest version gets fixes.

## What Barrow does to protect data

- The database itself keeps companies apart (row-level security). Tests try to break this.
- Sign-in with Keycloak. Site managers and platform admins must use an authenticator app; the sample managers skip this.
- Every upload gets a virus check. Photos, recordings and videos are made again as new files, so hidden details are removed.
- Links to photos, files and recordings stop working after a short time.
- Every change is in a log that shows when a line is missing or changed.

## What is not protected yet

- **The standard setup is for one computer.** Its passwords are public examples, Keycloak runs in development mode, and the connections between the services are not encrypted. Read [before other people use it](docs/settings.md#before-other-people-use-it).
- Nobody outside the project has tested the security.
- Data is not encrypted on the disk, and not on the phone. Notes that wait for signal are readable on an unlocked phone.
- Documents (PDF, Word, Excel) stay as they are. The name of the author can be inside.
- Anybody can make an account, and Barrow does not check the email address. Everybody with an account can see the names of the sites and companies, to ask to join. A site manager must still let them in.
- Whoever has a link to a photo or file can open it until the link stops working.
- There is no limit on how many requests one person can send to the API.
- Backups are your own work.
