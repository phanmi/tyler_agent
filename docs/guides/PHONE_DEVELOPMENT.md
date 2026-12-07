# Serve Tyler to a phone from the development machine

[Developer guide](DEVELOPMENT.md) | [Use Tyler on a phone](PHONE.md) | [Phone frontend record](../records/PHONE_FRONTEND.md) | [Documentation index](../README.md)

This guide is for using Tyler on a real phone from the development machine. The machine serves the built frontend over HTTPS with [Caddy](https://caddyserver.com), and a phone on the same network opens it in its browser.

Caddy signs the certificate with a certificate authority of its own. So each phone is given that authority's root certificate once, and loses it again when the check is over.

The [developer guide](DEVELOPMENT.md#networking-and-desktop-startup) says how signing in, the cookie and the files in `caddy/` work. This guide says what to do.

## Contents

- [What you need](#what-you-need)
- [Install Caddy](#install-caddy)
- [Make the access token, once](#make-the-access-token-once)
- [Choose the address](#choose-the-address)
- [Start](#start)
- [The root certificate](#the-root-certificate)
- [iPhone](#iphone)
- [Android](#android)
- [Open Tyler on the phone](#open-tyler-on-the-phone)
- [The development machine's own browser](#the-development-machines-own-browser)
- [When the check is over](#when-the-check-is-over)
- [When it does not work](#when-it-does-not-work)

## What you need

- **The development machine and the phone on the same network.**
- **Everything that [Run from source](DEVELOPMENT.md#run-from-source) needs:** the backend JAR from `mvn package`, the Python worker, and `npm ci` in `frontend/`.
- **Caddy on `PATH`,** in the version the server runs or a later one. [infra/aws/host.tf](../../infra/aws/host.tf) names that version.
- **Ports 80 and 443 free** on the development machine.
- **A screen lock on an Android phone.** Android asks for one before it takes a certificate.

## Install Caddy

Caddy is one program file. Either way puts it on `PATH`:

- **By hand:** download the Windows build from [Caddy's download page](https://caddyserver.com/download) or its [releases](https://github.com/caddyserver/caddy/releases), and put `caddy.exe` in a folder that is on `PATH`. Caddy's [install page](https://caddyserver.com/docs/install) calls this way official.
- **With a package manager:** `winget install CaddyServer.Caddy`, `scoop install caddy` or `choco install caddy`. Caddy's install page lists Scoop and Chocolatey as maintained by the community, and does not list winget.

Then check it in a new terminal:

```powershell
caddy version
```

## Make the access token, once

A phone signs in with the access token and stays signed in with it. So the development machine uses one token on every start, where `npm run dev` makes a new one each time.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep the 64 characters where you keep passwords. A password manager that the phone has too is the easiest way to get the token onto the phone.

Starting with another token signs every phone out. The phone then shows the token screen again.

## Choose the address

`TYLER_SITE_HOST` is what the phone opens to reach the development machine. Caddy issues the certificate for exactly this value. It can be either of these:

- **The machine's IP address on the network,** such as `192.168.1.20`. `ipconfig` shows it as the IPv4 address of the Wi-Fi or Ethernet adapter. A router can give the machine another address later; most can be told to always give the same one.
- **A name that the phone can turn into that address.** Whether a phone can do that for the machine's Windows name depends on the network and on the phone, so open the name in the phone's browser before you rely on it.

Starting without the variable lists the machine's name and its addresses.

Keep the address you chose. A phone ties its sign-in to the address, so another address means signing in again.

Add a port, as in `192.168.1.20:8443`, only when another program holds port 443. Caddy needs port 80 either way: there it sends a browser that asks over plain HTTP on to HTTPS.

## Start

From the repository root, in PowerShell:

```powershell
mvn package
cd frontend
npm ci
$env:TYLER_ACCESS_TOKEN = '<the token>'
$env:TYLER_SITE_HOST = '<the address>'
npm run phone
```

Put the real values between the quotes, in place of `<the token>` and `<the address>`.

The command builds the frontend, starts the backend, and starts Caddy in front of it. It prints `Starting Caddy for https://<the address>`, and Caddy's own lines follow. They say whether Caddy started. Leave the terminal open. Ctrl+C stops everything.

- **The two variables last as long as that PowerShell window.** A new window needs them again, with the same token.
- **The phone works on this machine's own data.** The backend uses the same workspace as `npm run dev`, with the same food, workouts, chat history and provider keys. Set `AGENT_WORKSPACE_DIR` to another folder to keep a check apart from them.
- **Windows Firewall has to let Caddy through.** The phone's requests come from the network, and Windows stops them until Caddy is allowed. Windows usually asks the first time Caddy starts: allow Caddy on private networks. Then make sure Windows takes the network for a private one. `Get-NetConnectionProfile` shows this as `NetworkCategory`. If it says `Public` for your home network, change the network's profile type to private in **Settings > Network & internet**, in the properties of the connection. In a PowerShell window that was opened as administrator, `Set-NetConnectionProfile -InterfaceAlias '<the name>' -NetworkCategory Private` does the same. `Get-NetConnectionProfile` shows the name as `InterfaceAlias`: it differs between a wired and a wireless connection, and with the language of Windows. A private network is safer than allowing Caddy on public networks.

## The root certificate

On its first start Caddy makes its certificate authority and keeps it in `%AppData%\Caddy\pki\authorities\local`:

| File | What it is |
|---|---|
| `root.crt` | The root certificate. It is not secret. This is the one file a phone gets. |
| `root.key` | The root's private key. **It never leaves the development machine.** |
| `intermediate.crt`, `intermediate.key` | What Caddy signs the site's certificate with. Caddy renews them itself. |

A phone that trusts the root accepts every certificate made with `root.key`, for any website. Whoever holds that key can pose as any site to that phone. So:

- **Copy only `root.crt`.** Never copy the folder.
- **Remove the root from each phone** when the check is over.

Starting Caddy puts the root into no trust store, not even this machine's.

The root is good for about ten years and stays the same from one start to the next, so a phone needs it once. Deleting `%AppData%\Caddy` makes Caddy start over with a new authority. Each phone then needs the new `root.crt`, and should lose the old one.

**Get `root.crt` onto the phone** the way you move any file: mail it to yourself, put it in a cloud folder, or copy it over a cable.

## iPhone

Apple describes these steps in [Install a configuration profile](https://support.apple.com/102400), [Trust manually installed certificate profiles](https://support.apple.com/102390) and [Review and delete configuration profiles](https://support.apple.com/guide/personal-safety/ips327569a75/web).

### Install and trust the root

1. Open `root.crt` on the iPhone, for example by tapping the mail attachment. The iPhone says **Profile Downloaded**.
2. Open **Settings** and tap **Profile Downloaded**. Tap **Install** and follow the screens.
3. Go to **Settings > General > About > Certificate Trust Settings**. Under **Enable full trust for root certificates**, turn on the switch for the certificate whose name starts with `Caddy Local Authority`.

Three things to know:

- **Step 3 is needed.** A certificate that was installed by hand is not trusted for websites until that switch is on.
- **Step 2 has a time limit.** The iPhone drops a downloaded profile that is not installed within 8 minutes, and it keeps only the last profile that was downloaded.
- **Stolen Device Protection can be in the way.** Away from a familiar place, the iPhone installs a profile only after that protection is turned off. Turn it on again afterwards.

### Remove the root

1. Go to **Settings > General > VPN & Device Management**.
2. Tap the profile whose name starts with `Caddy Local Authority`, then **Remove Profile**, and follow the screens. Some versions call the button **Delete Profile**.

## Android

The names below are the ones Google gives in [Add & remove certificates](https://support.google.com/pixelphone/answer/2844832). Other makers, Samsung among them, name and place these entries differently. The search field of Settings finds them under `certificate`.

### Install the root

1. Copy `root.crt` into the phone's storage, for example into Downloads.
2. Go to **Settings > Security & privacy > More security settings > Encryption & credentials > Install a certificate > CA certificate**.
3. Android warns about what such a certificate allows. That is the reason for the rule about `root.key` above. Tap **Install anyway**, confirm with the screen lock, and choose `root.crt`.

There is no second step as on the iPhone. On a Galaxy, Chrome and Samsung Internet both trust a root that was installed this way.

### Remove the root

1. Go to **Settings > Security & privacy > More security settings > Encryption & credentials > Trusted credentials**, and open the **User** tab. On some versions the root is under **User credentials** instead.
2. Tap the certificate whose name starts with `Caddy Local Authority`, then **Remove**.

## Open Tyler on the phone

1. In the phone's browser, open `https://<the address>`.
2. The page asks for the access token. Paste it and tap **Sign in**.

With the root in place the browser shows no certificate warning. If it shows one, do not go on past it and do not paste the token: the token is only safe on a connection the phone trusts. [When it does not work](#when-it-does-not-work) lists what to check.

[Use Tyler on a phone](PHONE.md) goes on from here. It says how to add Tyler to the home screen, what the token screen's messages mean, and what a phone shows when the token is replaced.

## The development machine's own browser

This machine's browser warns about the certificate too, because starting Caddy installs the root nowhere. To have this machine trust it, run this in a second terminal while `npm run phone` is running:

```powershell
caddy trust
```

It takes the root from the running Caddy and adds it to this machine's trust store. This takes the trust away again, also after Caddy has stopped:

```powershell
caddy untrust --cert "$env:APPDATA\Caddy\pki\authorities\local\root.crt"
```

## When the check is over

1. Remove the root from each phone, as described for the [iPhone](#remove-the-root) and for [Android](#remove-the-root-1).
2. Stop `npm run phone` with Ctrl+C.
3. Run `caddy untrust` as above, if this machine was made to trust the root.

## When it does not work

| What you see | What to check |
|---|---|
| `Could not start Caddy: Caddy was not found` | Caddy is not on `PATH` in this terminal. Open a new terminal after installing it, and run `caddy version`. |
| PowerShell says that `npm.ps1` cannot be loaded because running scripts is disabled | Run `npm.cmd run phone`. It is the same command, and the machine's execution policy stays as it is. |
| `TYLER_ACCESS_TOKEN is not set`, or `TYLER_SITE_HOST is not set` | The variables last only as long as the PowerShell window they were set in. Set both again. |
| `TYLER_ACCESS_TOKEN must be 64 characters of 0 to 9 and a to f` | The variable holds something other than the token: the placeholder `<the token>`, or a token with a part missing. The message gives the length of what it holds. Set the variable to the 64 characters from [Make the access token, once](#make-the-access-token-once). |
| Caddy ends with `bind: Only one usage of each socket address` | Another program holds port 80 or 443. `Get-NetTCPConnection -LocalPort 80,443 -State Listen` shows its process number. Stop that program. When only port 443 is held, a port in `TYLER_SITE_HOST` also helps. |
| Backend startup fails with `UNSUPPORTED_VERSION` | The Python worker is from an older build. The [developer guide](DEVELOPMENT.md#troubleshooting) has the command that rebuilds it. |
| The phone does not reach the address at all | The phone is on another network, or on a guest network that keeps devices apart. Windows Firewall does not let Caddy through: see [Start](#start), and **Windows Security > Firewall & network protection > Allow an app through firewall**. The machine has another address by now. A name the phone cannot resolve: use the IP address. |
| The phone warns about the certificate | The root is not on the phone. On an iPhone, its switch under Certificate Trust Settings is off. The address in the browser is not the value of `TYLER_SITE_HOST`. Or `%AppData%\Caddy` was deleted, and the phone still has the old root. |
| The token screen says `This is not the server's access token.` | The token that was pasted is not the value of `TYLER_ACCESS_TOKEN` in this start. |
| Right after the right token, the token screen comes back, empty and with no message | The browser did not keep the sign-in cookie. Allow cookies for this address in the browser's settings. A browser that blocks all cookies cannot stay signed in. |
| The phone asks for the token again | The machine was started with another token or another address, or the browser dropped its cookies, as a private tab does when it is closed. |
| Signing in answers 403 | The backend was not started by `npm run phone`. The [developer guide](DEVELOPMENT.md#troubleshooting) says what a backend behind a proxy needs. |
