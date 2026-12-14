# 1.0 production release roadmap

[Developer guide](guides/DEVELOPMENT.md)

Tyler 1.0 is complete when all of these are done:

1. **Cloud backend.** Run the backend on AWS.
2. **Mobile apps.** Make the frontend available on iOS and Android.
3. **Report button.** Add a button that generates a report of what you have done: daily average calories, macronutrient and micronutrient facts, workouts done, and what is lacking.
4. **Body tracking.** Extend user info to track age, weight, and other body facts.
5. **Private user data.** Encrypt user data so that an admin of the AWS backend cannot see other users' information.

Items are taken one at a time, starting with the cloud backend for a single user. Multi-user support comes after that.

## Issue categories

Every issue belongs to one of four categories. The category says what kind of work the issue is. The issue's label does not decide it: an issue with the `enhancement` label can be a feature, or work on the automation.

| Category | What belongs in it |
|---|---|
| **Feature** | Something new that the user of Tyler can do or see. |
| **Bugs and enhancement** | Something that Tyler does already and that is wrong, or that is made better without anything new for the user. |
| **Scaling** | What Tyler needs to serve more than one user, or to carry more data and load on the server. |
| **Automation** | Work on what runs in place of a person: CI, the Deploy workflow and the eval harness. |

### The issues that were open on 2026-12-14

**Feature**

| Issue | Why it is here |
|---|---|
| [#82](https://github.com/phanmi/tyler_agent/issues/82) Make agent settings configurable by the user | New controls in Settings. |
| [#106](https://github.com/phanmi/tyler_agent/issues/106) Ask the user for missing food details before saving | The agent acts in a new way: it asks before it saves a guess. |
| [#107](https://github.com/phanmi/tyler_agent/issues/107) Add a food portion estimation tool | A new tool for the agent. |
| [#126](https://github.com/phanmi/tyler_agent/issues/126) Record weight, height, exercise frequency and preferred split in the profile | New fields in the profile. This is item 4 of the list above. |
| [#127](https://github.com/phanmi/tyler_agent/issues/127) Overhaul the workout tooling | New workout tools for the agent. |
| [#128](https://github.com/phanmi/tyler_agent/issues/128) Add verification for the workout tooling | New checks, for the tools of #127. |

**Bugs and enhancement**

| Issue | Why it is here |
|---|---|
| [#83](https://github.com/phanmi/tyler_agent/issues/83) Make Python worker failures diagnosable: safe logs that reach the desktop log | A failure of the worker gets easier to find. The user gets nothing new. |
| [#119](https://github.com/phanmi/tyler_agent/issues/119) Report a failed workout plan transaction as a storage failure | A bug: the user sees the wrong error. |
| [#120](https://github.com/phanmi/tyler_agent/issues/120) Keep the list of write operations in one place | Four copies of one list become one. Nothing changes for the user. |
| [#148](https://github.com/phanmi/tyler_agent/issues/148) The deploy role names the repository in GitHub's old form, so the Deploy workflow cannot sign in | A bug in the Terraform files. It is a fault to repair and adds no automation, so it is not under Automation. |

**Scaling**

| Issue | Why it is here |
|---|---|
| [#81](https://github.com/phanmi/tyler_agent/issues/81) Encrypt all application-generated files and output at rest | The step towards private data for several users on one server, which is item 5 of the list above. |

**Automation**

| Issue | Why it is here |
|---|---|
| [#109](https://github.com/phanmi/tyler_agent/issues/109) Share the worker's run setup with the eval harness | It keeps the eval harness measuring the setup that the app uses. |
| [#114](https://github.com/phanmi/tyler_agent/issues/114) Recompute 25 older eval reference values from unrounded USDA data | It corrects the eval's reference data. |
| [#118](https://github.com/phanmi/tyler_agent/issues/118) Add eval cases that show what the name and count check is worth | New cases for the eval harness, and a run that compares the check off and on. |
| [#129](https://github.com/phanmi/tyler_agent/issues/129) Add an eval harness for the workout tooling | A second eval harness. |
