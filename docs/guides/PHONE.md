# Use Tyler on a phone

[Project README](../../README.md) | [Serve Tyler to a phone](PHONE_DEVELOPMENT.md) | [Documentation index](../README.md)

Tyler runs in a phone's browser and can be put on the home screen, where it opens like an app. Nothing comes from an app store. The phone shows what a Tyler server has saved, so it needs a connection to that server whenever it is used.

## Contents

- [What you need](#what-you-need)
- [Supported phones and browsers](#supported-phones-and-browsers)
- [Open Tyler and sign in](#open-tyler-and-sign-in)
- [Add Tyler to the home screen](#add-tyler-to-the-home-screen)
- [What is different on a phone](#what-is-different-on-a-phone)
- [When the connection is lost during a chat](#when-the-connection-is-lost-during-a-chat)
- [Sign out](#sign-out)
- [When the token is replaced on the server](#when-the-token-is-replaced-on-the-server)
- [When Tyler asks for the token again](#when-tyler-asks-for-the-token-again)
- [Remove Tyler from a phone](#remove-tyler-from-a-phone)
- [Your data](#your-data)

## What you need

- **A supported phone and browser.** [Supported phones and browsers](#supported-phones-and-browsers) lists them.
- **The address of a Tyler server.** It starts with `https://`.
- **That server's access token.** It is 64 characters long: the digits 0 to 9 and the letters a to f. Whoever runs the server has it.

Two kinds of server can serve Tyler to a phone:

- **A server on AWS,** for a phone on any network. It has a public name and a public certificate, so a phone needs no setup before it trusts it. [Cloud deployment](../deployment/CLOUD_DEPLOYMENT.md) says how it is deployed, and the [AWS setup](../../infra/aws/README.md) says how to find its address and read its token.
- **The development machine,** for phones on its own network. [Serve Tyler to a phone](PHONE_DEVELOPMENT.md) says how to start it, how to make the token, and what a phone needs before it trusts the machine's certificate.

**Treat the token like a password.** Tyler has no accounts. Every phone that signs in with the token sees and changes the same conversation, food records, workouts and settings.

## Supported phones and browsers

| Phone | Browsers |
|---|---|
| Samsung Galaxy S25 Ultra | Chrome, Samsung Internet |
| An iPhone that came out in the last five years | Safari |

- **Upright only.** Tyler has no layout for a phone turned on its side.
- **No tablets.** Tyler has no layout for them.
- **The smallest screen** that the layout is made for is the one of the iPhone SE of 2022.
- **The browser has to keep cookies** for Tyler's address, because a cookie is how the phone stays signed in. A private tab forgets the sign-in when it is closed.
- **Other phones and browsers** may work. They are not checked.

## Open Tyler and sign in

1. Open the server's address in the phone's browser.
2. Tyler asks for the access token. Paste it into **Access token** and tap **Sign in**. The field hides what you paste.
3. Tyler opens on the chat.

**If the browser warns about the server's certificate, stop.** Do not go on past the warning, and do not paste the token. The token is only safe on a connection that the phone trusts. For the development machine, [Serve Tyler to a phone](PHONE_DEVELOPMENT.md#when-it-does-not-work) lists what to check. A server on AWS has a public certificate, so a warning there means that something is wrong: check the address, and tell whoever runs the server.

**The phone stays signed in** as long as Tyler is used on it at least once in 90 days. Every use starts the 90 days again. The browser keeps the sign-in in a cookie that the scripts of a page cannot read, and Tyler keeps nothing else on the phone.

What the token screen can say:

| Message | What it means |
|---|---|
| `An access token is 64 characters: the digits 0 to 9 and the letters a to f. Check what you pasted.` | What you pasted is not a whole token, and Tyler did not send it. Copy the token again, all of it. |
| `This is not the server's access token.` | The server refused the token. It belongs to another server, or the server's token [was replaced](#when-the-token-is-replaced-on-the-server). |
| `Could not reach the server. Check the connection and try again.` | The phone has no connection to the server. |
| `Failed to sign in (HTTP 502)`, or the same with another number | The server's address answered, but Tyler behind it is not running or is still starting. Wait a little and try again, or tell whoever runs the server. |
| Nothing: right after **Sign in**, the token screen is back and empty | The browser did not keep the cookie. Allow cookies for Tyler's address in the browser's settings. |

## Add Tyler to the home screen

From the home screen, Tyler opens under its own name and icon, and it is made to open without the browser's address bar. The icon is a white T on pink, and the label under it is **Tyler**. The browser's install dialog and the phone's list of apps can say **Tyler Agent**.

Each browser has its own way to put it there. The names below are the makers' own, and a browser's version can name them differently.

**Tyler on the home screen can ask for the access token once more,** also when the browser was signed in before. Paste it again.

### Chrome on the Galaxy

Google describes these steps in [Use web apps](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid).

1. Open Tyler in Chrome.
2. Tap **More**, the three dots beside the address bar. Then tap **Install and create shortcut**, and then **Install**. Some versions of Chrome call the entry **Add to Home screen**.
3. Follow the instructions on the screen.

Choose **Install** and not **Create shortcut**. A shortcut opens Tyler in a browser tab.

### Samsung Internet on the Galaxy

1. Open Tyler in Samsung Internet.
2. Open the browser's menu, and choose the entry that adds the page to the home screen. [Samsung's page for developers](https://samsunginternet.github.io/docs/progressive-web-apps) calls it **Add shortcut on Home screen**. Versions of the browser differ in the name and in where the entry is.
3. Confirm.

If Tyler then opens from the home screen with the browser's address bar, remove it from the home screen and add it from [Chrome](#chrome-on-the-galaxy) instead.

### Safari on an iPhone

Apple describes these steps in [Turn a website into an app in Safari on iPhone](https://support.apple.com/guide/iphone/iphea86e5236/ios).

1. Open Tyler in Safari.
2. Tap the **Share** button. Where Safari shows none, it is in the page's menu.
3. Scroll down the list and tap **Add to Home Screen**.
4. Turn on **Open as Web App**, if the screen has that switch.
5. Tap **Add**.

## What is different on a phone

Tyler has the same screens as the desktop app, and the [README](../../README.md#using-tyler) says what each one does. Three things are in another place:

- **Chat, Workouts and Settings** are in a bar at the bottom of the screen.
- **The food calendar** takes the chat's place. **Calendar**, at the top of the chat, opens it, and **Back to chat** closes it. A message that you were typing is still there afterwards.
- **Send** sends a message. The Enter key of the on-screen keyboard starts a new line.

## When the connection is lost during a chat

A phone loses its connection when it goes to sleep or changes networks. The server goes on with a message that it has received. When that work succeeds, it saves the answer. So Tyler does not ask you to send the message again. It asks the server what became of that message, and then shows one of these:

| Tyler shows | What it means, and what to do |
|---|---|
| `Checking with the server what became of your message...` | Wait. The server answers when it has finished with the message, so this can take as long as an answer does. The message field and **Clear conversation** stay closed meanwhile. |
| Tyler's answer, and nothing about your message | The server answered your message. There is nothing to do. |
| `Tyler could not finish your message, and some of it may already be saved. Check the Calendar before sending it again.` | The server worked on your message and failed, and it may have saved something first. Your message is still in the conversation, and not in the message field. Read on below this table before you write it again. |
| `Tyler could not finish your message, and nothing of it was saved. It is back in the message field.` | Send it again when you like. |
| `Your message did not reach the server. It is back in the message field.` | Send it again when you like. |
| `The server cannot tell what became of your message. Check the conversation and the Calendar before sending it again. It is back in the message field.` | The server has no record of the message. That happens when it was restarted after you sent the message, and it may have worked on the message before. Tyler has loaded the conversation and the day's food records again. Read on below this table before you send the message. |
| `Tyler could not find out what became of your message.` | The server could not be asked. Tap **Try again**. Tyler also asks when you come back to it, and when the phone has its connection back. The message field and **Clear conversation** stay closed until the server has answered. |

Tyler does the same when you come back to it while an answer is still on its way: it asks the server about the message in place of waiting for the answer.

Two of these lines ask you to check first: the one that says some of your message may already be saved, and the one that says the server cannot tell. **After either, do not send the message again before you have looked at what it may have saved.** Sent again, a message does a second time what is done already: it records a food twice, or adds the same lines to a file twice.

Both lines name the Calendar. A message can save three kinds of things, and each has its own place to look:

- **Food records:** the **Calendar**.
- **A workout plan:** **Workouts**.
- **A text file in Tyler's workspace:** no screen shows it. Ask Tyler in the chat to show you what the file holds.

Look in every place that your message could have changed:

- **Nothing of it is there:** send the message again.
- **A part of it is there:** write a new message that asks only for what is missing.
- **You cannot tell:** do not send it again.

If a food record is there twice, delete one.

Closing Tyler and opening it again shows the conversation as the server has saved it.

## Sign out

1. Open **Settings**.
2. Under **This browser**, tap **Sign out**.

Tyler shows the token screen again. Two things to know:

- **Signing out covers one place.** Other phones stay signed in. If one phone asked for the token both in the browser and on the home screen, sign out in both.
- **Signing out needs the server.** Without an answer from it Tyler says `Could not confirm the sign-out, so this browser may still be signed in. Check the connection and try again.` Tap **Sign out** again when the connection is back. If the server did get the first try, Tyler shows the token screen at once.

## When the token is replaced on the server

Replacing the token signs every phone out at once. It is the only way to do that. It is what to do when a signed-in phone is lost, or when someone else has seen the token.

**What you see:** the next time Tyler asks the server for something, it shows the token screen, with no message.

**What to do:**

1. Get the new token from whoever runs the server.
2. Paste it into the token screen and tap **Sign in**.
3. Do the same on every other phone. Where a phone asked for the token both in the browser and on the home screen, it asks in both again.

The old token no longer works. Pasting it gets `This is not the server's access token.`

**Everything that the server has saved is kept.** The conversation, the food records, the workouts and the settings are on the server, and they do not depend on the token.

**What was only on the phone is not kept.** The token screen takes Tyler's place, so a message that you were typing is gone. Write it again after signing in.

**A message that you sent just before the token screen appeared** can be missing from the conversation afterwards. The server refuses a message that comes with the old token, and does nothing with it. A message that Tyler was still working on when the server was started with the new token is another matter: it can have saved something first. So before you write such a message again, look at what it was to save, as [after a lost connection](#when-the-connection-is-lost-during-a-chat).

**If you run the server:**

- **On AWS,** write a new token and deploy again. The [AWS setup](../../infra/aws/README.md#replace-the-access-token) has the command.
- **On the development machine,** make a new token and start with it. [Serve Tyler to a phone](PHONE_DEVELOPMENT.md#make-the-access-token-once) has the command.

## When Tyler asks for the token again

Tyler shows the token screen whenever the server does not accept what the phone holds. Paste the token again. The usual reasons:

- **The token was replaced** on the server. The old one is refused.
- **Tyler was not used on the phone for 90 days.**
- **The browser dropped its cookies.** Clearing the browser's data does that, and so does closing a private tab.
- **The address is another one.** A sign-in belongs to one address.
- **Tyler was opened from the home screen for the first time.**
- **You signed out and signed in again while another tab of Tyler was still waiting for an answer.** When that answer arrives, it can undo the new sign-in.

## Remove Tyler from a phone

1. [Sign out](#sign-out), so that the phone holds nothing that the server accepts.
2. Remove Tyler from the home screen as you remove any app.
3. If the phone trusts the development machine's root certificate, remove that too. [Serve Tyler to a phone](PHONE_DEVELOPMENT.md#when-the-check-is-over) says how.

## Your data

Everything is on the server: the conversation, the food records, the workouts, the profile, the provider settings and the API keys. The phone keeps its sign-in and nothing else.

The cookie of the sign-in holds the access token. So a phone that is signed in and unlocked can use Tyler. [Replace the token](#when-the-token-is-replaced-on-the-server) when such a phone is lost.

The server sends chat messages to the model provider that is chosen in Settings, as the [README](../../README.md#your-data) says for the desktop app.

The desktop app works on the data of its own computer. A phone does not show that data, unless that computer is the server that the phone signs in to.
