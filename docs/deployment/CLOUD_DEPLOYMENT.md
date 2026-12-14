# Running the backend as a Linux container

[Developer guide](../guides/DEVELOPMENT.md) | [File sandbox](../architecture/FILE_SANDBOX.md) | [Session lifecycle](../architecture/AGENT_SESSION.md) | [Use Tyler on a phone](../guides/PHONE.md)

The root `Dockerfile` builds one image. It holds the backend JAR and the Linux build of the Python worker that Java supervises. It also holds the web folder, `/app/web`: the built frontend, and the Caddy configuration that serves it to a phone's browser. The backend does not serve that folder. [Serving the page](#serving-the-page) says what does.

## Build and run

From the repository root:

```shell
docker build --tag tyler-backend .

export TYLER_ACCESS_TOKEN="$(openssl rand -hex 32)"
docker run --init --detach --name tyler \
  --publish 127.0.0.1:8080:8080 \
  --volume tyler-data:/data \
  --env TYLER_ACCESS_TOKEN \
  --env TZ=America/New_York \
  tyler-backend
```

| Environment variable | Value in the image | Notes |
|---|---|---|
| `TYLER_ACCESS_TOKEN` | None; required | 64 lowercase hexadecimal characters. Clients send it in `X-Tyler-Token`. A browser page sends it there once, to `POST /api/session`, and then carries the cookie it gets back. |
| `TZ` | None (UTC) | Set it to your zone. The agent's clock and food timestamps use the server's time zone. |
| `SERVER_ADDRESS` | `0.0.0.0` | Applies inside the container. Publish the port only to the reverse proxy. |
| `SERVER_PORT` | `8080` | |
| `SERVER_FORWARD_HEADERS_STRATEGY` | `native` | The backend takes the page's scheme, host and port from the `X-Forwarded-*` headers of the proxy in front of it. It believes them only from a private or loopback address. The [developer guide](../guides/DEVELOPMENT.md#networking-and-desktop-startup) says why a served page needs this. |
| `AGENT_WORKSPACE_DIR` | `/data/workspace` | Databases, settings, provider keys, chat history, and agent-written files. |
| `LOG_DIR` | `/data/logs` | Logs also go to standard output. |

## Operating rules

- **The token is mandatory.** A backend bound to a non-loopback address refuses to start without one, so a failed secret lookup cannot expose an open API.
- **Run exactly one container per data volume.** File locks and the conversation lane exist only inside one process, and chat history is a read-modify-write file. Stop the old container before starting a new one.
- **Keep `/data` on a local or block disk, such as EBS.** SQLite locking is not reliable on network filesystems.
- **Put HTTPS in front of the published port.** A chat holds one HTTP request through a queue wait of up to 30 seconds and then `agent.python.run-timeout` (5 minutes by default), so proxy and load balancer timeouts must be longer than the two combined.
- **Health checks must send the token.** Every path requires it. `GET /api/llm/settings` needs no provider key, and the backend does not start unless the worker became ready.
- **Keep logging at INFO.** DEBUG logs include chat and tool content.
- **Host directories mounted at `/data` must be owned by UID 10001**, the image's non-root user.
- **The agent's file tools act on `/data/workspace`** on the server, not on the client's computer.

## Serving the page

A phone's browser gets the page and the API from one address, so one proxy serves both. It serves the files of the web folder without a token. It passes `/api` to the backend, which asks for the token or the sign-in cookie on every request. [Use Tyler on a phone](../guides/PHONE.md) says what the person with the phone does.

The web folder has two parts:

| In the image | What it is |
|---|---|
| `/app/web/frontend` | The built frontend. |
| `/app/web/caddy` | The repository's [caddy/](../../caddy) folder. `Caddyfile.server` is the server's configuration. It imports the two files that the development machine uses too: the security headers and the routes, and the filter that keeps the token out of Caddy's log. |

`deploy/start-proxy-on-host.sh` starts Caddy for a host:

- **It mounts the folder that holds the web folder,** and runs Caddy with the web folder's `Caddyfile.server`.
- **It gives that file its three values:** the server's name, the folder of the built frontend, and the backend's address.
- **Caddy gets a public certificate for the name by itself.**
- **Until a deployment has put a web folder in place,** Caddy answers every request with 503 and `Tyler is not deployed yet`.

## Deploying to AWS

Create the infrastructure first, following [infra/aws](../../infra/aws/README.md). Then start a deployment from the **Deploy** workflow on the GitHub Actions page, or with `gh workflow run deploy.yml --ref main`. It only runs from `main`.

The workflow builds the image, runs the container smoke test, pushes the image to ECR, and runs `deploy/deploy-on-host.sh` on the host through SSM. [AWS deployment design](AWS_DEPLOYMENT_DESIGN.md) goes through the same release by hand, command by command, has the commands for checking the server and reading its logs, and gives the reasons for the design. One image is one version of the page, of Caddy's configuration and of the backend. The script:

1. Pulls the image, and copies its web folder to the host, beside the one in use. It writes the image's name into the copy.
2. Puts the new web folder in place, and has Caddy load its configuration. Caddy is not started again, and the old container still runs.
3. Stops the old container. A chat in progress is lost. Until the container has stopped, the new page is served beside the old backend.
4. Starts the new image, and polls `GET /api/llm/settings` with the token.
5. Removes the previous web folder, and the images that are no longer in use.

Before step 1 the script checks the host, and it changes nothing on a host that it refuses:

- **The data volume is not mounted.**
- **The host has no web folder.** It was created before Caddy served the page, and has to be [replaced once](../../infra/aws/README.md#replace-the-host).
- **The Caddy container is not running.** The `caddy` stream in CloudWatch says why it stopped. Replacing the host starts Caddy again.

A deployment can fail in two ways, and the workflow fails with it:

- **Caddy does not load the new configuration** in step 2. The script puts the previous web folder back. The backend is not touched.
- **The new image crashes, or does not answer within 3 minutes,** in step 4. The script puts the previous web folder back, has Caddy load it, and starts the image that web folder came out of. If Caddy does not load the previous configuration again, the script says that the rollback is not complete.

A rollback restores the page and the image, not the data, so anything the failed image wrote stays on the volume.

A deployment can also be stopped on the way, for example by a reboot of the host. The workflow fails when the host does not report a success. Run the deployment again:

- **Until the next deployment, the host stays as it was left.** It can serve the new page beside the old backend, or have no backend. After a reboot between the two moves of step 2 it has no web folder, so Caddy cannot start.
- **The next deployment first rolls back the one that was stopped.** That one did not reach step 5, so the previous web folder is still on the host. This happens after the checks of the host and before step 1:
  - **The backend:** if the host runs the image that the previous web folder came out of, the script waits for that backend to answer, as in step 4. If the host runs another image or none, or that backend does not answer, the script starts the image and waits for it.
  - **The page:** then the script puts the previous web folder back, and has Caddy load it. A Caddy that could not start is started again.
  - **The previous web folder stays where it is until the backend is back.** So when this is stopped on the way too, the next deployment does it again.
- **Whatever the next deployment then fails at, it leaves the host on one version:** the one before the deployment that was stopped. That holds for a pull that fails too.
- **What does not come back is printed, and the deployment goes on.** It replaces the page and the backend anyway.

A page that is open on a phone during a deployment keeps the scripts it has loaded. The next open gets the new page.

Workflow logs are public, so they never include the output of the deployed backend or of Caddy. To see why a deployment failed, read the `tyler-backend` stream in the `/tyler/containers` CloudWatch log group. When Caddy did not load the configuration, the reason is in the `caddy` stream. A failing smoke test prints its own containers' output, as it does in CI, but those containers run before the workflow signs in to AWS, with a throwaway volume and token.

## Verification

`bash deploy/smoke-test-image.sh <image>` runs the real image. It checks:

- **The backend:** it refuses to start without a token, the backend and the worker start, a request without the token gets 401, the container is not running as root, and saved data survives replacing the container.
- **The page, with Caddy in the host's version in front:** Caddy serves the image's web folder without a token and with the `Content-Security-Policy` header, `/api` through Caddy still needs the token, signing in works as a browser does it, and Caddy's log does not hold the token.

`deploy/test-deploy-on-host.sh` runs the host deployment script against real Docker, with Caddy started as the host starts it. It checks:

- **What the script refuses:** an unmounted data volume, a host without a web folder, and a Caddy that is not running. The test looks for the reason of each in what the script prints.
- **A deployment:** the first one starts the backend and serves the page, and the next one replaces the page. The deployments leave no Docker volume behind that nothing uses.
- **A configuration that Caddy does not load:** the previous page is served, and the backend's container is the same one as before.
- **A rollback:** an image whose backend cannot start leaves the previous image running and the previous page served. When Caddy cannot load the previous configuration again, the script says that the rollback is not complete.
- **A deployment that was cut off:** the next one first goes back to the version before it. The test stops a deployment at three points, and for the last two it kills the script:
  - **Between the two moves of the web folder, with a Caddy that then starts again.** Caddy finds no web folder, and Docker keeps starting it. The next deployment gets it to run, and its rollback serves the previous page.
  - **When Caddy serves the new page and the old backend still runs.** The next deployment's image cannot start, and its rollback leaves the page and the image from before.
  - **When the old backend is gone and the new one has not started, and then once more in the recovery.** The second deployment is killed where it starts the old image again: in one run before Docker has started it, and in another right after. There the test keeps that backend from answering until a deployment waits for it. The third deployment's image cannot be pulled. The page and the image from before run all the same, and the backend answers when that deployment ends.

`deploy/test-format-blank-volume-on-host.sh` runs `deploy/format-blank-volume-on-host.sh`, the part of the host's first boot that decides whether the data volume is formatted. It makes the devices itself, and checks:

- **A device that holds nothing is formatted as ext4.** The device is filled with random bytes, because a new encrypted volume does not read as zeros.
- **A device that holds a filesystem keeps it.** This is what a replaced host finds.
- **A device whose filesystem has lost its start is not formatted,** and the script says that the filesystem looks damaged. The test overwrites the first superblock and what lies behind it, and leaves the first copy of the superblock.
- **A device that holds nothing and cannot be read at its end is not formatted,** and the script says that it cannot be read.

The **Backend container smoke** CI job runs the three scripts and the worker bundle tests against the Linux build. None of the scripts reaches a real host, so the public certificate and the rest of the host's first boot are seen only on AWS.

These checks make no model-provider calls. After deploying, send one real chat that uses a tool, such as recording a food.
