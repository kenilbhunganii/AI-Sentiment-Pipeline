<#
.SYNOPSIS  Creates the Azure foundation (run by YOU, after `az login`). Nothing here runs automatically.
.EXAMPLE   .\infra\deploy.ps1 -Team kenil -Location francecentral -AlertEmail me@example.com -GhOwner myuser -GhRepo AI-Sentiment-Pipeline
.NOTES     Order matters: Cosmos DB first (most often refused for capacity -> validates the region early).
           Idempotent where the CLI allows it: re-running after a failure skips what exists.
           Requires the GHCR image to exist (push to main once so CI publishes it, and make the package public).
#>
param(
  [Parameter(Mandatory)][string]$Team,          # lowercase letters/digits, <= 10 chars (storage name st<team>pipe)
  [Parameter(Mandatory)][string]$Location,      # from discover-region.ps1
  [Parameter(Mandatory)][string]$AlertEmail,
  [Parameter(Mandatory)][string]$GhOwner,
  [Parameter(Mandatory)][string]$GhRepo,
  [string]$ImageTag = "1.0.0",
  [switch]$Yes
)
$ErrorActionPreference = "Stop"
if ($Team -notmatch '^[a-z0-9]{3,10}$') { throw "Team must be 3-10 lowercase letters/digits" }

$RG="rg-projet-$Team"; $ST="st${Team}pipe"; $COSMOS="cosmos-$Team"; $ENVN="cae-$Team"; $FUNC="func-$Team"
$LAW="log-$Team"; $AI="appi-$Team"; $APP="api-$Team"; $AG="ag-$Team"
$IMAGE = ("ghcr.io/{0}/{1}/api:{2}" -f $GhOwner.ToLower(), $GhRepo.ToLower(), $ImageTag)

function Step($m) { Write-Host "`n=== $m" -ForegroundColor Cyan }
function AzX { & az @args; if ($LASTEXITCODE -ne 0) { throw "az $($args -join ' ') failed (exit $LASTEXITCODE). See infra/README.md troubleshooting." } }
function Exists($cmd) { $null = & az @cmd 2>$null; return ($LASTEXITCODE -eq 0) }

AzX account show --query "{subscription:name,id:id}" -o table
Write-Host "Resource group: $RG | Region: $Location | Image: $IMAGE"
if (-not $Yes -and (Read-Host "Create resources in THIS subscription? (type yes)") -ne "yes") { return }

Step "Resource providers (once per subscription)"
foreach ($p in "Microsoft.Web","Microsoft.App","Microsoft.EventGrid","Microsoft.DocumentDB",
               "Microsoft.OperationalInsights","Microsoft.Insights","Microsoft.ManagedIdentity","Microsoft.Consumption") {
  AzX provider register --namespace $p | Out-Null }

Step "Resource group + tags"
AzX group create -n $RG -l $Location --tags projet=dscc equipe=$Team -o none

Step "Budget `$25 with alerts at 20/50/80 % (cost safety first)"
$first = (Get-Date -Day 1).ToString("yyyy-MM-01"); $end = (Get-Date).AddYears(1).ToString("yyyy-MM-01")
$sub = (az account show --query id -o tsv)
$thr = 20,50,80 | ForEach-Object { '"n{0}":{{"enabled":true,"operator":"GreaterThan","threshold":{0},"contactEmails":["{1}"],"thresholdType":"Actual"}}' -f $_, $AlertEmail }
$body = '{{"properties":{{"category":"Cost","amount":25,"timeGrain":"Monthly","timePeriod":{{"startDate":"{0}T00:00:00Z","endDate":"{1}T00:00:00Z"}},"notifications":{{{2}}}}}}}' -f $first, $end, ($thr -join ",")
$tmp = New-TemporaryFile; Set-Content $tmp $body
AzX rest --method put --url "https://management.azure.com/subscriptions/$sub/resourceGroups/$RG/providers/Microsoft.Consumption/budgets/budget-dscc?api-version=2023-05-01" --body "@$tmp" -o none
Remove-Item $tmp

Step "Cosmos DB Free Tier (first: validates the region)"
if (-not (Exists @("cosmosdb","show","-n",$COSMOS,"-g",$RG))) {
  AzX cosmosdb create -n $COSMOS -g $RG --enable-free-tier true --locations regionName=$Location failoverPriority=0 isZoneRedundant=False -o none }
AzX cosmosdb sql database create -a $COSMOS -g $RG -n pipeline --throughput 400 -o none
AzX cosmosdb sql container create -a $COSMOS -g $RG -d pipeline -n inferences --partition-key-path /fileName -o none
# FALLBACK (only if Cosmos is refused in every allowed region): Azure Table Storage - see infra/README.md

Step "Storage account (LRS, no public blob access), containers, queue, static website, versioning"
AzX storage account create -n $ST -g $RG -l $Location --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false -o none
AzX storage account blob-service-properties update --account-name $ST -g $RG --enable-versioning true -o none
foreach ($c in "input","output","rejected","models") { AzX storage container create --account-name $ST -n $c --auth-mode login -o none }
AzX storage queue create --account-name $ST -n inference-requests --auth-mode login -o none
AzX storage blob service-properties update --account-name $ST --static-website --index-document index.html --auth-mode login -o none
# NOTE: --auth-mode login needs "Storage Blob/Queue Data Contributor" for YOUR user on the account:
$me = (az ad signed-in-user show --query id -o tsv 2>$null)
if (-not $me) { Write-Warning "Cannot read Entra ID (school tenant). Assign yourself the data roles in the portal, or use --auth-mode key for these 4 commands." }

Step "Log Analytics (cap 0.2 GB/day) + workspace-based Application Insights"
AzX monitor log-analytics workspace create -g $RG -n $LAW -l $Location --quota 0.2 -o none
$LAW_ID = az monitor log-analytics workspace show -g $RG -n $LAW --query id -o tsv
AzX monitor app-insights component create --app $AI -g $RG -l $Location --workspace $LAW_ID --kind web -o none
$AI_CONN = az monitor app-insights component show --app $AI -g $RG --query connectionString -o tsv

Step "Container Apps: ONE environment + API at 0 replicas"
$LAW_CID = az monitor log-analytics workspace show -g $RG -n $LAW --query customerId -o tsv
$LAW_KEY = az monitor log-analytics workspace get-shared-keys -g $RG -n $LAW --query primarySharedKey -o tsv
AzX containerapp env create -n $ENVN -g $RG -l $Location --logs-workspace-id $LAW_CID --logs-workspace-key $LAW_KEY -o none
AzX containerapp create -n $APP -g $RG --environment $ENVN --image $IMAGE --target-port 8000 --ingress external `
   --cpu 0.25 --memory 0.5Gi --min-replicas 0 --max-replicas 2 --secrets "appinsights-conn=$AI_CONN" `
   --env-vars "APPLICATIONINSIGHTS_CONNECTION_STRING=secretref:appinsights-conn" MODEL_VERSION=1.0.0 -o none
$yaml = (Get-Content "$PSScriptRoot\containerapp.template.yaml" -Raw).Replace("{{IMAGE}}", $IMAGE)
$out = New-Item -ItemType Directory -Force "$PSScriptRoot\.generated"; Set-Content "$out\containerapp.yaml" $yaml
AzX containerapp update -n $APP -g $RG --yaml "$out\containerapp.yaml" -o none   # adds liveness/readiness probes
$API_FQDN = az containerapp show -n $APP -g $RG --query properties.configuration.ingress.fqdn -o tsv

Step "Function App (Flex Consumption, Python 3.12, 512 MB) + system identity + settings"
AzX functionapp create -n $FUNC -g $RG --storage-account $ST --app-insights $AI --flexconsumption-location $Location `
   --runtime python --runtime-version 3.12 --instance-memory 512 -o none
AzX functionapp identity assign -n $FUNC -g $RG -o none
$WEB_ORIGIN = (az storage account show -n $ST -g $RG --query primaryEndpoints.web -o tsv).TrimEnd("/")
$COSMOS_EP = az cosmosdb show -n $COSMOS -g $RG --query documentEndpoint -o tsv
AzX functionapp config appsettings set -n $FUNC -g $RG -o none --settings `
   "AzureWebJobsStorage__accountName=$ST" "AzureWebJobsStorage__credential=managedidentity" `
   "COSMOS_ENDPOINT=$COSMOS_EP" "COSMOS_DATABASE=pipeline" "COSMOS_CONTAINER=inferences" `
   "API_URL=https://$API_FQDN" "ALLOWED_ORIGIN=$WEB_ORIGIN" "MAX_FILE_BYTES=1048576" "MAX_ROWS=500"
AzX functionapp cors add -n $FUNC -g $RG --allowed-origins $WEB_ORIGIN -o none   # platform-level CORS: dashboard origin only

Write-Host "`nDONE. Next: .\infra\setup-identity.ps1 -Team $Team -GhOwner $GhOwner -GhRepo $GhRepo" -ForegroundColor Green
Write-Host "API:       https://$API_FQDN/health`nDashboard: $WEB_ORIGIN/`n(Event Grid subscription + alert are created by post-deploy.ps1 AFTER the first Functions deployment.)"
