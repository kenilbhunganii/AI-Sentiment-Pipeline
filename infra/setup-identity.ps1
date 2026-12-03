<#
.SYNOPSIS  One-time role assignments + OIDC identity for GitHub Actions. Run as the subscription OWNER.
           (The GitHub identity itself is only Contributor on the resource group and cannot assign roles.)
.PARAMETER Private  Use the branch subject (private repo without environments) instead of the 'production' environment.
#>
param([Parameter(Mandatory)][string]$Team, [Parameter(Mandatory)][string]$GhOwner,
      [Parameter(Mandatory)][string]$GhRepo, [switch]$Private)
$ErrorActionPreference = "Stop"
$RG="rg-projet-$Team"; $ST="st${Team}pipe"; $COSMOS="cosmos-$Team"; $FUNC="func-$Team"; $ID="id-github-$Team"
function AzX { & az @args; if ($LASTEXITCODE -ne 0) { throw "az $($args -join ' ') failed" } }

Write-Host "=== Function App identity -> Storage + Cosmos DB (least privilege)" -ForegroundColor Cyan
$PID_ = az functionapp identity show -n $FUNC -g $RG --query principalId -o tsv
$ST_ID = az storage account show -n $ST -g $RG --query id -o tsv
foreach ($r in "Storage Blob Data Owner","Storage Queue Data Contributor") {
  AzX role assignment create --role $r --assignee-object-id $PID_ --assignee-principal-type ServicePrincipal --scope $ST_ID -o none }
# Cosmos DB data plane (not an Azure RBAC role): Built-in Data Contributor
AzX cosmosdb sql role assignment create -a $COSMOS -g $RG --scope "/" --principal-id $PID_ --role-definition-id 00000000-0000-0000-0000-000000000002 -o none

Write-Host "=== GitHub Actions identity (OIDC, no secret)" -ForegroundColor Cyan
AzX identity create -n $ID -g $RG -o none
$subject = if ($Private) { "repo:${GhOwner}/${GhRepo}:ref:refs/heads/main" } else { "repo:${GhOwner}/${GhRepo}:environment:production" }
AzX identity federated-credential create -n github-main --identity-name $ID -g $RG `
   --issuer https://token.actions.githubusercontent.com --subject $subject --audiences api://AzureADTokenExchange -o none
$GH_PID = az identity show -n $ID -g $RG --query principalId -o tsv
AzX role assignment create --role Contributor --assignee-object-id $GH_PID --assignee-principal-type ServicePrincipal `
   --scope (az group show -n $RG --query id -o tsv) -o none
# Needed by deploy.yml to publish the dashboard with --auth-mode login (scoped to the storage account only):
AzX role assignment create --role "Storage Blob Data Contributor" --assignee-object-id $GH_PID `
   --assignee-principal-type ServicePrincipal --scope $ST_ID -o none

Write-Host "`nAdd these as GitHub *secrets* (identifiers only, not sensitive):" -ForegroundColor Green
"AZURE_CLIENT_ID       = " + (az identity show -n $ID -g $RG --query clientId -o tsv)
"AZURE_TENANT_ID       = " + (az account show --query tenantId -o tsv)
"AZURE_SUBSCRIPTION_ID = " + (az account show --query id -o tsv)
Write-Host "And a GitHub *variable*:  TEAM = $Team`nFederated subject used: $subject"
