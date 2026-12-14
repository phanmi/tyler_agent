# AWS infrastructure

[Container guide](../../docs/deployment/CLOUD_DEPLOYMENT.md)

Terraform for one backend host for a single user: an EC2 instance, an encrypted data volume with daily snapshots, an Elastic IP, a DNS record, an ECR repository, a CloudWatch log group, and the role GitHub Actions deploys with. Caddy on the host serves HTTPS under one name, `api.` followed by your domain: the page for a phone's browser, and `/api` from the backend container. There is no SSH; connect with SSM Session Manager.

Terraform state is kept in this directory and ignored by Git. It holds no secrets, but keep a copy: without it, Terraform cannot manage these resources.

## Set up

1. Make sure the region still has its default VPC and a default subnet in zone `a`, which the host uses. If the default VPC was deleted, restore it and its subnets with `aws ec2 create-default-vpc`. If only the subnet was deleted, restore it with `aws ec2 create-default-subnet --availability-zone <region>a`, for example `us-east-2a`.
2. Get a domain with exactly one Route 53 hosted zone. Registering through Route 53 creates the zone. For a domain from another registrar, create the zone with `aws route53 create-hosted-zone` and set the domain's nameservers to the four it returns.
3. Install the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and [Terraform](https://developer.hashicorp.com/terraform/install), and sign in with `aws login`.
4. Create the access token in [AWS CloudShell](https://console.aws.amazon.com/cloudshell/), in the region you deploy to (`us-east-2` by default). It stays out of Terraform state.

   ```shell
   aws ssm put-parameter --region us-east-2 --type SecureString \
     --name /tyler/access-token --value "$(openssl rand -hex 32)"
   ```

5. Write the two values that Terraform needs into `terraform.tfvars` in this directory. Terraform reads that file at every command, so no later command needs a `-var`, and Git ignores it.

   ```hcl
   domain_name           = "example.com"
   github_subject_prefix = "repo:OWNER@123456/NAME@456789"
   ```

   `github_subject_prefix` names the one repository whose main branch can deploy, and has no default. This command prints your repository's value:

   ```shell
   gh api repos/OWNER/NAME/actions/oidc/customization/sub --jq .sub_claim_prefix
   ```

   GitHub writes a repository into its tokens in one of [two forms](https://docs.github.com/en/actions/reference/security/oidc): with the numeric IDs of the owner and of the repository, as `repo:OWNER@123456/NAME@456789`, or without them, as `repo:OWNER/NAME`. The command prints the form that the repository's tokens have, and the role accepts only that one. The value changes when the repository is renamed or transferred, and when an older repository moves to the form with IDs. Until the role has the new value, the "Sign in to AWS" step of a deployment fails with `Not authorized to perform sts:AssumeRoleWithWebIdentity`.

   Then create the infrastructure from this directory, and review the plan before confirming it:

   ```shell
   terraform init
   terraform apply
   ```

   An AWS account can hold only one GitHub OIDC provider. If yours already has one, run `terraform import aws_iam_openid_connect_provider.github <its ARN>` first, and make sure the plan does not remove an audience something else relies on.

6. Give the deploy workflow its settings, using your own [time zone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). The role ARN is a secret only to keep the account ID out of the public workflow logs.

   ```shell
   gh secret set AWS_DEPLOY_ROLE_ARN --body "$(terraform output -raw deploy_role_arn)"
   gh variable set TIME_ZONE --body America/New_York
   ```

7. Give the host a few minutes to finish its first boot, then [deploy](../../docs/deployment/CLOUD_DEPLOYMENT.md#deploying-to-aws). Until the first deployment, the host answers every request with 503 and `Tyler is not deployed yet`.

   The first boot formats the data volume only when it holds nothing, and keeps a volume that holds a filesystem as it is. It reads a volume without a filesystem in full before it formats it, so a larger volume makes that first boot longer. It stops, and says why, at a volume that cannot be read or whose filesystem looks damaged.

   A host that refuses connections after those minutes did not finish its first boot: on the host, the end of `/var/log/cloud-init-output.log` names the command that the first boot stopped at.

`terraform output api_url` prints the address. A phone's browser opens it and asks for the access token once, as [Use Tyler on a phone](../../docs/guides/PHONE.md) says. To read the token, run this in CloudShell:

```shell
aws ssm get-parameter --region us-east-2 --with-decryption \
  --name /tyler/access-token --query Parameter.Value --output text
```

The deploy workflow sets its region in `.github/workflows/deploy.yml`. Change it there if you deploy somewhere other than `us-east-2`.

The data volume has `prevent_destroy` set, so `terraform destroy` stops with an error rather than deleting your data.

## Replace the host

Replacing the host with `terraform apply -replace=aws_instance.host` keeps the data volume, and Caddy's certificate with it. The backend does not run on the new host until you deploy again.

The first boot sets up how Caddy runs, and Terraform does not apply a change of it to a host that exists. So these reach a host only when it is replaced:

- **A change to `bootstrap.sh.tftpl`, to `deploy/format-blank-volume-on-host.sh` or to `deploy/start-proxy-on-host.sh`.**
- **Another version of Caddy,** which is `caddy_image` in `host.tf`.

A host that was created before Caddy served the page has to be replaced once. A deployment to such a host stops before it changes anything, and says that `/opt/tyler/web` is missing.

A deployment also stops, with nothing changed, when the host's Caddy container is not running. The `caddy` stream in the `/tyler/containers` CloudWatch log group says why it stopped. A new host starts Caddy on its first boot.

## Replace the access token

Every deployment reads the token from the parameter and starts the backend with it. So write a new value, and deploy again:

```shell
aws ssm put-parameter --region us-east-2 --type SecureString --overwrite \
  --name /tyler/access-token --value "$(openssl rand -hex 32)"
```

Every phone then has to sign in again with the new token. [Use Tyler on a phone](../../docs/guides/PHONE.md#when-the-token-is-replaced-on-the-server) says what its user sees.
