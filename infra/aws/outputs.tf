output "api_url" {
  description = "Address of the server. A phone's browser opens it, and the API is under /api."
  value       = "https://${local.api_hostname}"
}

output "instance_id" {
  description = "Host to connect to with SSM Session Manager."
  value       = aws_instance.host.id
}

output "ecr_repository_url" {
  description = "Registry the deploy pipeline pushes backend images to."
  value       = aws_ecr_repository.backend.repository_url
}

output "deploy_role_arn" {
  description = "Role the GitHub Actions deploy workflow assumes."
  value       = aws_iam_role.deploy.arn
}

output "log_group_name" {
  description = "CloudWatch log group for the host's containers."
  value       = aws_cloudwatch_log_group.containers.name
}
