variable "domain_name" {
  description = "Domain with an existing Route 53 hosted zone, for example example.com."
  type        = string
}

variable "api_subdomain" {
  description = "Subdomain the page and the backend are served from."
  type        = string
  default     = "api"
}

variable "region" {
  description = "AWS region for every resource."
  type        = string
  default     = "us-east-2"
}

variable "github_subject_prefix" {
  description = "Start of the subject in the tokens that GitHub gives the workflows of the repository whose main branch can deploy. `gh api repos/OWNER/NAME/actions/oidc/customization/sub --jq .sub_claim_prefix` prints it."
  type        = string
  default     = "repo:phanmi@40930834/tyler_agent@1353260075"

  # The value is "repo:", the owner, a slash and the repository, each with or without its numeric
  # ID. A colon after them would start the branch, which deploy.tf adds.
  validation {
    condition     = can(regex("^repo:[^:/]+/[^:/]+$", var.github_subject_prefix))
    error_message = "The value of github_subject_prefix must be \"repo:\", the owner, a slash and the repository, as GitHub writes them in its tokens, with no branch after them. An example is repo:octo-org@123456/octo-repo@456789. To print the value of a repository, run \"gh api repos/OWNER/NAME/actions/oidc/customization/sub --jq .sub_claim_prefix\"."
  }
}

variable "instance_type" {
  description = "EC2 instance type for the single backend host."
  type        = string
  default     = "t3.small"
}

variable "root_volume_gb" {
  description = "Size of the host's root disk, which holds the OS and container images."
  type        = number
  default     = 20
}

variable "data_volume_gb" {
  description = "Size of the disk holding the backend's databases and files."
  type        = number
  default     = 10
}

variable "snapshot_retention_days" {
  description = "Number of daily data volume snapshots to keep."
  type        = number
  default     = 14
}

variable "log_retention_days" {
  description = "Days to keep container logs in CloudWatch."
  type        = number
  default     = 14
}

variable "image_retention_count" {
  description = "Number of backend images to keep in ECR for rollback."
  type        = number
  default     = 10
}
