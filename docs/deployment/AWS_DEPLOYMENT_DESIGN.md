# A release to AWS by hand, and how the deployment is designed

[Cloud deployment](CLOUD_DEPLOYMENT.md) | [AWS infrastructure](../../infra/aws/README.md)

The **Deploy** workflow puts a new version of Tyler on the server. This document goes through the same release as a person would do it by hand. Then it has the commands for checking the server and reading its logs by hand. Last, it says how the workflow and its scripts are designed, and why.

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
- **A root shell on the host.** The host has no SSH. SSM Session Manager opens a shell on it, as [On the host](#on-the-host) says, and `terraform output instance_id` prints the host to connect to. That shell belongs to the user `ssm-user`, and `sudo -i` makes it root's. The `aws` commands on the host use the host's own role, `tyler-host`, which may pull the image and read the token.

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

By hand, become root once, before anything else:

```shell
sudo -i
```

A `sudo` in front of each command is not enough for these steps:

- **`sudo` gives a command a new environment,** without the token that step 6 reads. The `docker run` of step 11 would then pass on no token, and the backend refuses to start without one.
- **A redirect is made by the shell, and not by the command.** The last line of step 8 would write its file as `ssm-user`, which may not write there.

The script gets three values as its arguments. By hand, set them in the root shell. The region and the time zone are the deployment's own, and the two here are examples:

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

    **On a host's first release, step 10 found no image,** and `previous` is empty. Then stop after the first of the three: there is no image to start. The page from before is back, which answers `Tyler is not deployed yet`, and the host has no backend, as before the release. The script stops there too, and says that there is no previous image.

### From anywhere: check the release

15. **Check that the server answers,** whichever way the release ended. The workflow does not do this step: the script asks the backend on the host itself, and nothing asks through the public address.

    ```shell
    # The server's address. `terraform output api_url`, in infra/aws, prints it.
    URL=https://api.example.com

    curl --silent --max-time 15 --output /dev/null --write-out '%{http_code}\n' "$URL/"
    curl --silent --max-time 15 --output /dev/null --write-out '%{http_code}\n' "$URL/api/llm/settings"
    ```

    The first command prints `200` for the page. The second prints `401`: the backend answers, and asks for the token, which the request did not send. [Check the server and read its logs by hand](#check-the-server-and-read-its-logs-by-hand) says what other answers mean, and where to look then.

    Then send one real chat that uses a tool, such as recording a food. No step above calls a model provider.

### What the workflow and its scripts add to these steps

- **Nobody opens a shell on the host or holds an AWS key.** [The workflow](#the-workflow-deployyml) signs in for one run, and [the script reaches the host through SSM](#sending-the-script-send-deploy-to-hostsh).
- **Two releases cannot run at once.** The workflow lets a second run wait, and the script takes a lock on the host.
- **A release that was stopped on the way is rolled back** at the start of the next one, as [A release that was cut off](#a-release-that-was-cut-off) says.
- **A failure ends in a message that says what was put back,** and in a failed workflow.
- **The same script is run by a test** against real Docker, where these failures are made to happen.

## Check the server and read its logs by hand

Nothing watches the server: Terraform sets up no alarm. A person looks, and this is how, from the outside in. Every command here reads, and changes nothing.

### From anywhere: does the server answer?

These are the two commands of step 15.

```shell
# The server's address. `terraform output api_url`, in infra/aws, prints it.
URL=https://api.example.com

curl --silent --max-time 15 --output /dev/null --write-out '%{http_code}\n' "$URL/"
curl --silent --max-time 15 --output /dev/null --write-out '%{http_code}\n' "$URL/api/llm/settings"
```

| The page | The API | What it means | Where to look next |
|---|---|---|---|
| `200` | `401` | Everything is up. Caddy serves the page, and the backend answers: it asks for the token, which the request did not send. | Nowhere. |
| `200` | `502` | Caddy runs, and the backend does not answer it. | [The containers](#on-the-host), and the `tyler-backend` stream of [the logs](#the-logs). |
| `503` | `503` | The host has had no release since it was made. Caddy answers `Tyler is not deployed yet`. | Deploy. |
| `000` | `000` | Nothing answered. Caddy does not run, the host is stopped, or its first boot did not end. | [The host](#from-a-machine-with-the-aws-cli-the-host), and then the containers. |

### From a machine with the AWS CLI: the host

```shell
# An example. Use the region of the deployment, which is AWS_REGION in .github/workflows/deploy.yml.
export AWS_REGION=us-east-2

HOST="$(aws ec2 describe-instances \
    --filters "Name=tag:Name,Values=tyler-host" "Name=instance-state-name,Values=running" \
    --query 'Reservations[].Instances[].InstanceId' --output text)"
echo "$HOST"

aws ec2 describe-instance-status --instance-ids "$HOST" \
    --query 'InstanceStatuses[].[InstanceState.Name,SystemStatus.Status,InstanceStatus.Status]' --output text

aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$HOST" \
    --query 'InstanceInformationList[].[PingStatus,LastPingDateTime]' --output text
```

- **The first command finds the host as a release does:** by its tag, among the running instances. When it prints nothing, no such instance runs, and a release would stop with `no running instance is tagged Name=tyler-host`.
- **The second prints `running ok ok`** for an instance that runs and passes the two status checks of AWS.
- **The third prints `Online`** and a time, when the SSM agent on the host is connected. Only then can a release or a session reach the host.

### The logs

Both containers write to the CloudWatch log group `/tyler/containers`, which keeps a line for 14 days by default.

| Stream | What it holds |
|---|---|
| `tyler-backend` | The backend's log. |
| `caddy` | Caddy's log, as JSON lines. A request that went well has no line: Caddy writes a request only with an error that it reports. What `caddy reload` printed in a release is here too. |

```shell
# The last 30 minutes of each stream. --since also takes hours, days and weeks, as 2h, 1d and 1w.
aws logs tail /tyler/containers --log-stream-names tyler-backend --since 30m
aws logs tail /tyler/containers --log-stream-names caddy --since 30m

# Stay on the log, and print new lines as they come. Ctrl+C ends it.
aws logs tail /tyler/containers --log-stream-names tyler-backend --follow

# Only the lines that hold a word.
aws logs tail /tyler/containers --log-stream-names tyler-backend --since 1d --filter-pattern ERROR
```

- **Each line starts with the time that AWS got it, in UTC, and the stream's name.** The backend's own time follows, in the server's time zone.
- **The log is private to the AWS account, and the repository is public.** Read a part of the log before you paste it into an issue. At the level INFO it holds no chat content, and at DEBUG it does.
- **The backend also writes its log to the data volume,** into `/var/lib/tyler/backend/logs` on the host.

### The last release

```shell
gh run list --workflow deploy.yml --limit 5
# With the ID of a run that failed, from the list.
gh run view RUN_ID --log-failed
```

The step "Deploy on the host" of a run holds what the script printed on the host. SSM has the same, for each command that it ran there:

```shell
aws ssm list-commands --instance-id "$HOST" --max-items 5 \
    --query 'Commands[].[CommandId,RequestedDateTime,Status]' --output table
# With the ID of a command, from the list.
aws ssm get-command-invocation --instance-id "$HOST" --command-id COMMAND_ID \
    --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
```

| The workflow stops at | It says | Where to look |
|---|---|---|
| Check the branch and settings | `Deployments run only from main.` or `Set the TIME_ZONE repository variable.` | The branch that the run was started from, and step 6 of [infra/aws](../../infra/aws/README.md). |
| Smoke-test the backend image | `FAILED:` and a reason, with the end of its containers' output | The image. Nothing has reached AWS. |
| Sign in to AWS | `Not authorized to perform sts:AssumeRoleWithWebIdentity` | The repository that the role names: step 5 of [infra/aws](../../infra/aws/README.md). |
| Deploy on the host | `no running instance is tagged Name=tyler-host` | [The host](#from-a-machine-with-the-aws-cli-the-host). |
| Deploy on the host | `another deployment is still running on the host` | A release that has not ended. A cancelled workflow leaves its command running on the host. |
| Deploy on the host | `/var/lib/tyler is not mounted` | The data volume, [on the host](#on-the-host). |
| Deploy on the host | `the caddy container is not running` | The `caddy` stream. Nothing was changed. |
| Deploy on the host | `Caddy did not load the new configuration` | The `caddy` stream. The backend was not touched, and the message says whether the previous page is back. |
| Deploy on the host | `the new image did not become healthy` | The `tyler-backend` stream. The message says whether the previous version runs again. |
| Deploy on the host | `the deployment on the host ended with status: TimedOut`, or `no result` | The host's connection to SSM. The host did not pick the command up, or the script did not end in its 20 minutes. |

[Deploying to AWS](CLOUD_DEPLOYMENT.md#deploying-to-aws) says what the host serves after each of these, and what the next release does about it.

### On the host

The host has no SSH. There are two ways in, and both go through SSM:

- **A shell.** `aws ssm start-session --target "$HOST"` opens one. It needs the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html) for the AWS CLI. Without the plugin, the EC2 console opens a shell in the browser: select the instance, choose Connect, and then Session Manager. The shell belongs to the user `ssm-user` and not to root, so put `sudo` in front of the commands below.
- **One command, without a shell.** This is how a release runs its script, and the command runs as root. The second command may need a moment before it has the result.

  ```shell
  command_id="$(aws ssm send-command --instance-ids "$HOST" --document-name AWS-RunShellScript \
      --parameters 'commands=["docker ps --all"]' --query Command.CommandId --output text)"
  aws ssm get-command-invocation --instance-id "$HOST" --command-id "$command_id" \
      --query '[Status,StandardOutputContent,StandardErrorContent]' --output text
  ```

| The question | The command | A healthy answer |
|---|---|---|
| Do both containers run? | `docker ps --all` | `caddy` and `tyler-backend`, both with the status `Up`. |
| Has the backend crashed? | `docker inspect --format '{{.State.Status}} {{.RestartCount}} {{.State.StartedAt}}' tyler-backend` | `running`, a count of restarts that does not grow, and the time of the backend's last start. |
| Which version runs? | `cat /opt/tyler/web/image` and `docker inspect --format '{{.Config.Image}}' tyler-backend` | The same image name twice: the page and the backend are of one release. |
| Was a release cut off? | `ls /opt/tyler` | Only `web`. A `web.previous` means that a release was stopped on the way. |
| Is the data volume mounted? | `mountpoint /var/lib/tyler` | `/var/lib/tyler is a mountpoint` |
| Is there room on the disks? | `df -h / /var/lib/tyler` | Room on both: the root disk holds the images, and the data volume the data. |
| Is there memory left? | `free -m` and `docker stats --no-stream` | Memory in the column `available`. |
| Does the backend answer on the host itself? | The commands of step 6, and the `curl` command of step 12. These need no `sudo`. The other command of step 12 is the one of the second row. | `200` |
| Did the first boot end? | `tail -n 30 /var/log/cloud-init-output.log` | No line that starts with `The first boot stopped:`. |
| Does Docker run? | `systemctl status docker --no-pager` | `active (running)` |

What to do about an answer that is not healthy is in two places. [Deploying to AWS](CLOUD_DEPLOYMENT.md#deploying-to-aws) has a release that failed or was cut off. [Replace the host](../../infra/aws/README.md#replace-the-host) has a host whose first boot or whose Caddy has to be made again.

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
- **It does not check the server from outside.** The script asks the backend on the host itself, and nothing asks through the public address. Step 15 is a person's.
- **It does not watch the server.** Terraform sets up no alarm, so a server that has stopped answering is found by the person who uses it, or with [the checks above](#check-the-server-and-read-its-logs-by-hand).
