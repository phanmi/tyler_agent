# Documentation

[Project README](../README.md) · [Developer guide](guides/DEVELOPMENT.md)

Each document is in the folder for what it is. A new document goes in the folder whose description fits it, and gets a row here.

## Guides

How to set up, run and change the project. Start here.

| Document | What it covers |
|---|---|
| [Developer guide](guides/DEVELOPMENT.md) | Running from source, the architecture, the repository layout, the HTTP API, configuration, testing, release versions and troubleshooting. |
| [Install prerequisites (Windows)](guides/SETUP.md) | Installing the tools the project needs, for a first Java or React project, and getting an API key. |
| [Use Tyler on a phone](guides/PHONE.md) | For the person who holds the phone: the supported phones and browsers, signing in with the access token, adding Tyler to the home screen, and what to do when the token is replaced on the server. |
| [Serve Tyler to a phone](guides/PHONE_DEVELOPMENT.md) | Serving the app from the development machine to a real phone over HTTPS, and installing and removing Caddy's root certificate on an iPhone and on an Android phone. |

## Standards

The rules a change has to follow. Read the one for the area you work on before changing code.

| Document | What it covers |
|---|---|
| [Backend standards](standards/BACKEND_STANDARDS.md) | Coding and design rules for the Java backend. |
| [Python agent standards](standards/PYTHON_AGENT_STANDARDS.md) | Coding and design rules for the Python agent worker and its tools (PY-01 onward). |
| [Frontend standards](standards/FRONTEND_STANDARDS.md) | Coding and design rules for React, CSS and Electron (FE-01 onward). |

## Architecture

How the parts work and what they promise each other.

| Document | What it covers |
|---|---|
| [Agent protocol](architecture/AGENT_PROTOCOL.md) | The contract between Java and the Python worker: fields, limits and failure codes. |
| [Agent sessions](architecture/AGENT_SESSION.md) | The session model, its states and message types, and what Java and Python are each responsible for. |
| [Agent operations](architecture/AGENT_OPERATIONS.md) | The operation bridge to Java's services, the tools, provider behavior and limits. |
| [File sandbox](architecture/FILE_SANDBOX.md) | How file access is kept inside the workspace. |

## Deployment

How a build is packaged, released and run.

| Document | What it covers |
|---|---|
| [Cloud deployment](deployment/CLOUD_DEPLOYMENT.md) | Running the backend as a Linux container, serving the page for phones beside it, and deploying both to AWS. |
| [AWS deployment design](deployment/AWS_DEPLOYMENT_DESIGN.md) | One release to AWS as a person would do it by hand, step by step. The commands for checking the server and reading its logs by hand. How the Deploy workflow and its scripts are designed, with the reasons. |
| [Desktop packaging](deployment/DESKTOP_PACKAGING.md) | Packaging the Windows desktop app and accepting the offline bundle. |
| [Agent rollout](deployment/AGENT_ROLLOUT.md) | Rolling out the Python agent, and recovering when it fails. |

## Records

The plan and the dated record of one large piece of work. A record says what was decided and done, and when, so it is searched more than it is read through.

| Document | What it covers |
|---|---|
| [Agent migration](records/AGENT_MIGRATION.md) | Moving the agent from Java to Python. |
| [Verification overhaul](records/VERIFICATION_OVERHAUL.md) | Splitting food verification into separate checks (issue #113). |
| [Phone frontend](records/PHONE_FRONTEND.md) | Running the frontend on iPhone and Android as a home-screen web app (issue #123). |

## Evals

[`evals/`](evals/) holds one folder for each topic. Each eval run has a write-up, named for its date, and the report the eval harness generated, whose name ends in `-report.md`. The [eval harness guide](../agent-python/evals/README.md) says how to run one.

## Releases

[`releases/`](releases/) holds the notes for each published release, named for its version.

## Roadmap

[The roadmap](ROADMAP.md) lists what Tyler 1.0 needs, and sorts the open issues under four labels.
