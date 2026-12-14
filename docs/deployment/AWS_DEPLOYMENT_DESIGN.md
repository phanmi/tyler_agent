# A release to AWS by hand, and how the deployment is designed

[Cloud deployment](CLOUD_DEPLOYMENT.md) | [AWS infrastructure](../../infra/aws/README.md)

The **Deploy** workflow puts a new version of Tyler on the server. This document goes through the same release as a person would do it by hand. Then it says how the workflow and its scripts are designed, and why.

To deploy, use the workflow, as [Deploying to AWS](CLOUD_DEPLOYMENT.md#deploying-to-aws) says. The steps by hand are here to show what the workflow does. Their commands are the ones that the workflow and its scripts run, with the scripts' constants written out. The tests run the scripts, and not this sequence.

## Where everything is

| Part | Where | What it holds |
|---|---|---|
| The image | Built from the root `Dockerfile` | One version of everything that a release replaces: the backend, the Python worker, and the web folder `/app/web` with the built page and Caddy's configuration. |
| The registry | ECR, the repository `tyler-backend` | The images that were pushed. A tag cannot be moved to another image. |
| The host | One EC2 instance, tagged `Name=tyler-host` | Docker, with two containers on the Docker network `tyler`: `caddy` and `tyler-backend`. |
| The web folder | `/opt/tyler/web`, on the host's root disk | The page and Caddy's configuration out of the image in use, and the file `image` with that image's name. |
| The data volume | `/var/lib/tyler` on the host, a disk of its own | `backend`, which the backend sees as `/data`, and `caddy`, where Caddy keeps its certificate. |
| The access token | The parameter `/tyler/access-token` in SSM Parameter Store | The token that the backend is started with. |
| The logs | The CloudWatch log group `/tyler/containers` | The streams `tyler-backend` and `caddy`. |

A release replaces the web folder and the backend container, and has Caddy load the new configuration. No step of a release copies, moves or restores data: the data volume stays mounted where it is. A release runs no Terraform.

## One release by hand

What it needs:

- **The infrastructure,** created as [infra/aws](../../infra/aws/README.md) says, and a host that has finished its first boot.
- **An x86-64 machine with Docker, the AWS CLI, bash and a checkout of `main`.** Docker builds the image for the machine that it runs on, and the host is x86-64. An image that was built on an ARM machine passes the smoke test there, and cannot start on the host.
- **An AWS sign-in that may push to the registry and open a session on the host.** The workflow signs in as the role `tyler-deploy`, which only a workflow on `main` of the one repository can take. By hand, a person uses their own sign-in.
- **A root shell on the host.** The host has no SSH. SSM Session Manager opens a shell on it, and `terraform output instance_id` prints the host to connect to. The `aws` commands on the host use the host's own role, `tyler-host`, which may pull the image and read the token.

### On your machine: build, test and push

These are the steps of `.github/workflows/deploy.yml`.

1. **Check out `main`.** The workflow refuses every other branch.

2. **Build the image.**

   ```shell
   docker build --tag tyler-backend:deploy .
   ```

3. **Test the image before it leaves the machine.** The smoke test starts the real image with a volume and a token of its own, and with Caddy in front of it. [Verification](CLOUD_DEPLOYMENT.md#verification) lists what it checks.

   ```shell
   bash deploy/smoke-test-image.sh tyler-backend:deploy
   ```

4. **Push the image under a tag that was never used, and print its name with the digest.** The registry does not let a tag move, so every push needs a new one. The workflow makes the tag from the commit, the run and the attempt.

   ```shell
   # An example. Use the region of the deployment, which is AWS_REGION in .github/workflows/deploy.yml.
   export AWS_REGION=us-east-2
   # Any tag that the registry does not have yet.
   IMAGE_TAG=by-hand-1

   registry="$(aws sts get-caller-identity --query Account --output text).dkr.ecr.${AWS_REGION}.amazonaws.com"
   aws ecr get-login-password | docker login --username AWS --password-stdin "$registry"
   docker tag tyler-backend:deploy "${registry}/tyler-backend:${IMAGE_TAG}"
   docker push "${registry}/tyler-backend:${IMAGE_TAG}"
   digest="$(aws ecr describe-images --repository-name tyler-backend \
     --image-ids "imageTag=${IMAGE_TAG}" --query 'imageDetails[0].imageDigest' --output text)"
   echo "${registry}/tyler-backend@${digest}"
   ```

   The host is given the name that the last line prints, and not the tag.

### On the host: replace the page and the backend

These are the steps of `deploy/deploy-on-host.sh`, in its order, as root. The workflow opens no shell: it sends the script to the host, and waits for its result.

The script gets three values as its arguments. By hand, set them first. The region and the time zone are the deployment's own, and the two here are examples:

- **The region** is `AWS_REGION` in `.github/workflows/deploy.yml`, as in step 4.
- **The time zone** is the repository variable `TIME_ZONE`. On your machine, `gh variable get TIME_ZONE` prints it.

```shell
IMAGE='<the name that step 4 printed>'
# Examples. Use the deployment's own region and time zone.
AWS_REGION=us-east-2
TIME_ZONE=America/New_York
```

5. **Check the host.** Nothing has changed yet, so stopping here leaves the host as it was.

   ```shell
   mountpoint --quiet /var/lib/tyler || echo "FAILED: /var/lib/tyler is not mounted"
   [[ -d /opt/tyler/web || -d /opt/tyler/web.previous ]] || echo "FAILED: /opt/tyler/web is missing"
   docker container inspect --format '{{.State.Running}}' caddy
   [[ ! -d /opt/tyler/web.previous ]] || echo "The last deployment was cut off"
   ```

   - **The data volume must be mounted.** Without it, Docker would make the folder on the root disk, and the backend would start with no data.
   - **The host must have a web folder.** A host from before Caddy served the page has none, and has to be [replaced once](../../infra/aws/README.md#replace-the-host).
   - **Caddy must run,** so the third command must print `true`. Only a running Caddy can load the new configuration.
   - **No `web.previous` should be there.** A release removes that folder when it ends. One that is there means that the last release was stopped on the way, and the script first puts the host back on the version before it. [A release that was cut off](#a-release-that-was-cut-off) says how.

6. **Read the access token into the shell's environment.** The backend is started with it, and the check in step 12 sends it.

   ```shell
   TYLER_ACCESS_TOKEN="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
       --name /tyler/access-token --query Parameter.Value --output text)"
   export TYLER_ACCESS_TOKEN
   ```

7. **Pull the image.** The old backend still runs.

   ```shell
   aws ecr get-login-password --region "$AWS_REGION" \
       | docker login --username AWS --password-stdin "${IMAGE%%/*}"
   docker pull --quiet "$IMAGE"
   ```

8. **Copy the web folder out of the image, beside the one in use,** and write the image's name into the copy. The container is only created, and never started.

   ```shell
   rm -rf /opt/tyler/web.new
   holder="$(docker create "$IMAGE")"
   docker cp "${holder}:/app/web" /opt/tyler/web.new
   docker rm --volumes "$holder"
   echo "$IMAGE" >/opt/tyler/web.new/image
   ```

9. **Put the new web folder in place, and have Caddy load its configuration.** Caddy is not started again, and the old backend still runs.

   ```shell
   mv /opt/tyler/web /opt/tyler/web.previous
   mv /opt/tyler/web.new /opt/tyler/web
   docker exec caddy sh -c \
       "caddy reload --config '/opt/tyler/web/caddy/Caddyfile.server' --adapter caddyfile >/proc/1/fd/2 2>&1"
   ```

   When the last command fails, Caddy has kept the configuration that it runs. Then put the previous web folder back, have Caddy load it, and stop. The backend was not touched, and none of these commands touches it:

   ```shell
   rm -rf /opt/tyler/web.new
   mv /opt/tyler/web /opt/tyler/web.new
   mv /opt/tyler/web.previous /opt/tyler/web
   rm -rf /opt/tyler/web.new
   docker exec caddy sh -c \
       "caddy reload --config '/opt/tyler/web/caddy/Caddyfile.server' --adapter caddyfile >/proc/1/fd/2 2>&1"
   ```

10. **Note the image to go back to,** which is the one that the previous web folder came out of. On a new host, no release has put that folder there, and it names no image.

    ```shell
    previous="$(cat /opt/tyler/web.previous/image 2>/dev/null || true)"
    ```

11. **Stop the old backend, and start the new one.** From here until the new backend answers, the page is served and `/api` is not. A chat in progress is lost. A host before its first release has no backend to stop.

    ```shell
    docker stop --time 30 tyler-backend
    docker rm tyler-backend

    docker run --init --detach --restart unless-stopped --name tyler-backend --network tyler \
        --publish 127.0.0.1:8080:8080 \
        --volume /var/lib/tyler/backend:/data \
        --env TYLER_ACCESS_TOKEN \
        --env TZ="$TIME_ZONE" \
        --log-driver awslogs \
        --log-opt awslogs-region="$AWS_REGION" \
        --log-opt awslogs-group=/tyler/containers \
        --log-opt awslogs-stream=tyler-backend \
        "$IMAGE"
    ```

12. **Wait until the new backend answers.** The script repeats these two commands every 2 seconds, for up to 3 minutes. It goes on when the first one prints `200`. It gives up when the time is over, or when the second one no longer prints `0`: Docker has then started the backend again after a crash.

    ```shell
    curl --silent --max-time 10 --output /dev/null --write-out '%{http_code}' \
        --header "X-Tyler-Token: ${TYLER_ACCESS_TOKEN}" http://127.0.0.1:8080/api/llm/settings
    docker inspect --format '{{.RestartCount}}' tyler-backend
    ```

13. **Clean up.** The previous web folder goes, and with it the sign of a release that has not ended. Docker removes every image that no container uses.

    ```shell
    rm -rf /opt/tyler/web.previous
    docker image prune --all --force
    ```

Then send one real chat that uses a tool, such as recording a food. No step above calls a model provider.

#### When the new backend does not answer

14. **Go back to the previous version.** First remove the backend that failed:

    ```shell
    docker rm --force tyler-backend
    ```

    Then, in this order:

    - **Put the previous web folder back, and have Caddy load it,** with the second block of step 9.
    - **Start the image from step 10,** with the `docker run` command of step 11, and `"$previous"` in the place of `"$IMAGE"`.
    - **Wait for it,** as in step 12.

    This brings back the page and the image, and not the data: what the failed backend wrote stays on the volume.

### What the workflow and its scripts add to these steps

- **Nobody opens a shell on the host or holds an AWS key.** [The workflow](#the-workflow-deployyml) signs in for one run, and [the script reaches the host through SSM](#sending-the-script-send-deploy-to-hostsh).
- **Two releases cannot run at once.** The workflow lets a second run wait, and the script takes a lock on the host.
- **A release that was stopped on the way is rolled back** at the start of the next one, as [A release that was cut off](#a-release-that-was-cut-off) says.
- **A failure ends in a message that says what was put back,** and in a failed workflow.
- **The same script is run by a test** against real Docker, where these failures are made to happen.

## How the deployment is designed

### What the design has to respect

| A fact about Tyler | What follows for a release |
|---|---|
| **Only one backend may run on a data volume.** Its file locks and its conversation lane exist inside one process, and chat history is a file that is read, changed and written back. | The old backend is stopped before the new one is started, so every release has a time without a backend. Two releases never run at once. There is one host. |
| **The data is SQLite databases and files.** SQLite's locking is not reliable on a network filesystem. | The data is on a block volume, which is a disk of its own and not the host's root disk. A replaced host gets the same volume. |
| **A chat holds one HTTP request for minutes:** up to 30 seconds of waiting in the queue, and then the run's limit, which is 5 minutes by default. | Nothing in front of the backend may end a request sooner. Caddy on the host sets no timeout for the backend's answer, and has none by default. |
| **The repository is public, and so are the logs of its workflows.** | The logs never show the token, the AWS account number or the output of a deployed container. The reason for a failure is in CloudWatch. |
| **No secret is in the repository or in Terraform's state.** | The token is made by hand in Parameter Store, and the host reads it at every release. GitHub holds no AWS key. |
| **The host has no SSH.** | A release reaches the host through SSM, as an administrator does. Only the ports 80 and 443 are open. |

### Who does what

| Part | Runs | Its job |
|---|---|---|
| `Dockerfile` | On the runner | Builds the one image, in four stages: the backend JAR, the Linux worker, the page, and the image that runs. |
| `.github/workflows/deploy.yml` | On a GitHub runner | Builds and tests the image, signs in to AWS, pushes the image, and starts the next script. |
| `deploy/send-deploy-to-host.sh` | On the runner | Finds the host, sends it `deploy-on-host.sh` through SSM, waits, and reports the result. |
| `deploy/deploy-on-host.sh` | On the host, as root | The release itself: steps 5 to 14 above. |
| `infra/aws/bootstrap.sh.tftpl` | On the host, once, at its first boot | Installs Docker, mounts the data volume, and starts Caddy. It holds the next two scripts. |
| `deploy/format-blank-volume-on-host.sh` | In the first boot | Formats the data volume when it holds nothing. |
| `deploy/start-proxy-on-host.sh` | In the first boot | Starts the Caddy container. |
| `infra/aws/*.tf` | With Terraform, by a person | The host, the volume, the registry, the log group, and the two roles: `tyler-host` for the host and `tyler-deploy` for the workflow. |

### The workflow: `deploy.yml`

- **It is started by hand, and only from `main`.** The first step refuses another branch with a message. The role refuses it too: `tyler-deploy` accepts only a token whose subject names the `main` branch of the one repository.
- **It builds and tests the image before it signs in to AWS.** An image that fails the smoke test is never pushed. The smoke test prints its containers' output when it fails, and that is safe in a public log, because those containers have a volume and a token of their own.
- **It signs in with a token that GitHub issues for the run,** and stores no AWS key. AWS exchanges the token for temporary credentials of the role.
- **The role can do four things:** push to the one repository of the registry, find instances, send the document `AWS-RunShellScript` to the one host, and read a command's result.
- **The role's ARN is kept as a secret, and the sign-in masks the account number.** The ARN holds the account number, and the logs are public.
- **Every run and every attempt pushes under its own tag,** made of the commit, the run and the attempt, because the registry does not let a tag move.
- **The host gets the image by its digest.** The workflow asks the registry for the digest of what it pushed, and passes on the name with it.
- **A second run waits for the first.** It is not cancelled, and neither is the first.
- **The image is built and tested on an x86-64 runner, and the host is x86-64 too.**

### Sending the script: `send-deploy-to-host.sh`

- **The host is found by its tag, among the running instances.** So a release still finds the host after it was replaced.
- **The script travels with the command.** `deploy-on-host.sh` is not installed on the host: every release sends the script of the commit that it deploys, so the host cannot run an older one.
- **It is sent base64-encoded,** so that nothing in it needs quoting for the host's shell. It is encoded before the command is put together: a script that cannot be read then stops the release. Inside the command, the failure would go unnoticed, and the host would report a success for running nothing.
- **Two time limits.** The host gets 2 minutes to pick the command up, so that a host that was unreachable does not start a release long after the workflow has given up. The script gets 20 minutes, which covers a pull, a start that fails and a rollback, after a rollback of a release that was cut off.
- **The runner waits for the result, and prints what the script printed.** The workflow fails unless the host reports a success. That includes a host that reports nothing in time.

### On the host: `deploy-on-host.sh`

**Before it changes anything**

- **It takes a lock.** A cancelled workflow leaves its command running on the host, so the workflow's own queue does not keep the next release from overlapping it. A release that finds the lock taken stops.
- **It checks the host,** as in step 5, and stops with the reason.
- **It reads the token at every release.** So the token is replaced by writing a new value and deploying again.

**One image is one version**

- **The page and Caddy's configuration come out of the backend's image.** So one image is one version of all three, and a release ends with all three out of the same image. The [phone frontend record](../records/PHONE_FRONTEND.md) has this as decision D19.
- **The web folder is on the root disk, and not on the data volume,** because every release makes it again from the image.
- **The web folder records its image,** in the file `image`. A rollback starts the image that the previous web folder names, whatever container the host runs at that moment.
- **Caddy has the folder above the web folder mounted, read-only, and not the web folder itself.** A release replaces the web folder by renaming, and a mount of the folder itself would stay with the old one.

**The order of the steps**

- **The new web folder is made beside the one in use,** as `web.new`, and takes its place by two renames. The one that was in place stays beside it, as `web.previous`, until the new backend answers. So going back does not depend on what the previous image holds.
- **Caddy loads the new configuration while it runs, and is not started again.** It takes a configuration only if it loads, and otherwise keeps the one it runs.
- **It does so while the old backend still runs.** A configuration that does not load then costs no time without a backend: the script puts the previous web folder back, and the backend was not touched. This is decision D22 of the record.
- **What `caddy reload` prints goes to Caddy's own output,** and so to CloudWatch, because the script's output is public.
- **The old backend is stopped before the new one is started,** because only one may run. Until the old one has stopped, the new page is served beside the old backend.

**How the new backend is started**

- **`--publish 127.0.0.1:8080:8080`:** the port is open on the host itself only, for the check of step 12. Caddy reaches the backend by its name, on the Docker network. The backend believes forwarded headers from a private or loopback address, so the port must not be open to anyone else.
- **`--volume /var/lib/tyler/backend:/data`:** the backend's part of the data volume. The first boot made that folder for user 10001, the image's user, which is not root.
- **`--env TYLER_ACCESS_TOKEN`, with no value:** Docker takes the value from the environment of the script.
- **`--restart unless-stopped`:** Docker starts the backend again after a crash, and after a reboot of the host.
- **The `awslogs` options:** the backend's output goes to CloudWatch, to the stream `tyler-backend`.

**How it knows that the backend is up**

- **It asks `GET /api/llm/settings`, with the token, for a 200.** Every path needs the token, and this one needs no provider key. The backend does not start unless the worker became ready, so one answer shows that both are up.
- **A crash ends the wait early.** Docker starts a crashed backend again, and the script sees that in the container's count of restarts.
- **It waits 3 minutes,** longer than the 90 seconds of the smoke test, because the host is a small instance.

**How it fails**

- **A release that fails goes back to the previous version:** the page, and then the image. When a part does not come back, the script says which one: the page, the backend, or both.
- **The release has failed whether or not the rollback worked.** The script ends with an error, and the workflow fails.
- **A rollback brings back the page and the image, and not the data.**
- **Nothing that it prints holds the token or a container's output.** A failure of Caddy or of the backend names the two log streams to read.

#### A release that was cut off

A reboot of the host, for example, can stop the script between two steps. [Deploying to AWS](CLOUD_DEPLOYMENT.md#deploying-to-aws) says what the host then serves. The design is this:

- **The previous web folder is the sign.** A release that ends leaves no `web.previous`, whether it succeeded or rolled back. So a `web.previous` at the start of a release means that the one before did not end. That folder and the image that it names are the last version that a release ended with.
- **The next release first goes back to that version,** before it pulls anything. So whatever it fails at later, it leaves the host on one version.
- **The backend comes back first, and the page last.** The folder that is the sign stays where it is until the backend is back. When this is stopped on the way too, the sign is still there, and the release after it does the same again. This is decision D25 of the record.
- **A backend of that image that already runs is waited for,** like one that was just started, because the release before can have left it starting. One that does not answer is replaced. This is decision D26.
- **A Caddy that could not start is started again.** After a reboot between the two renames, the host has no web folder, and Docker keeps starting Caddy with a wait that grows.
- **What does not come back is printed, and the release goes on,** because it replaces the page and the backend anyway.
- **Until that next release, the host stays as it was left.** The failed workflow is the sign, and running the workflow again is the repair.

### The first boot: what a release relies on

A release makes no Caddy container, makes no folder on the data volume, and installs nothing. The host's first boot has done that, once.

- **It runs once.** Terraform does not apply a change of the first boot's script to a host that exists, so such a change reaches a host only when the host is [replaced](../../infra/aws/README.md#replace-the-host).
- **The data volume is formatted only when it holds nothing.** A replaced host finds the filesystem of the host before it, and keeps it. The volume is mounted by its filesystem's ID.
- **Caddy is started with the web folder's configuration.** Until the first release, that is a placeholder that answers 503 and `Tyler is not deployed yet`. Caddy gets its certificate with it, and keeps the certificate on the data volume, so a replaced host does not ask for a new one.
- **No container can read the credentials of the host's role.** The instance hands them out one network hop away only, and a container on a Docker bridge network is further away. Caddy, the container that the internet reaches, runs on such a network, and so does the backend.
- **The two scripts that the first boot holds are files of their own.** Terraform puts their text into the first boot's script. As files, the tests run the same lines that a host runs.
- **When it stops, it names the command that it stopped at,** in `/var/log/cloud-init-output.log` on the host.

### What the tests run

[Verification](CLOUD_DEPLOYMENT.md#verification) lists the checks. The design behind them:

- **The tests run the real scripts against real Docker.** `test-deploy-on-host.sh` replaces the AWS CLI and the CloudWatch log options, and nothing else. It starts Caddy as the first boot does, in the version that the host runs.
- **The failures are made to happen:** an image whose backend cannot start, a configuration that Caddy does not load, and a script that is killed between two steps.
- **None of them reaches AWS.** The sign-in, the push, SSM, the public certificate and the rest of the first boot are seen only on a real host.

### What the design does not do

- **It does not release without a pause.** The backend is down from the stop of the old one until the new one answers, and a chat in progress is lost.
- **It does not undo what a failed version wrote.** The data volume has daily snapshots, and no release takes or uses one.
- **It does not repair a release that was cut off by itself.** The next release does.
- **It does not deploy an older version.** The workflow builds `main` as it is, and takes no image or commit as an input.
- **It does not deploy on a merge.** A person starts every release.
