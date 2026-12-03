<#
.SYNOPSIS  Run AFTER the first successful Functions deployment (the dispatcher must exist, otherwise
           Event Grid endpoint validation fails). Creates the Event Grid subscription + the alert.
#>
param([Parameter(Mandatory)][string]$Team, [Parameter(Mandatory)][string]$AlertEmail)
$ErrorActionPreference = "Stop"
$RG="rg-projet-$Team"; $ST="st${Team}pipe"; $FUNC="func-$Team"; $AI="appi-$Team"; $AG="ag-$Team"
function AzX { & az @args; if ($LASTEXITCODE -ne 0) { throw "az $($args -join ' ') failed" } }

Write-Host "=== Event Grid: BlobCreated on input/ -> dispatcher" -ForegroundColor Cyan
AzX eventgrid event-subscription create -n blob-to-dispatcher `
  --source-resource-id (az storage account show -n $ST -g $RG --query id -o tsv) `
  --endpoint-type azurefunction --endpoint "$(az functionapp show -n $FUNC -g $RG --query id -o tsv)/functions/dispatcher" `
  --included-event-types Microsoft.Storage.BlobCreated --subject-begins-with /blobServices/default/containers/input/ -o none

Write-Host "=== Action group (email) + alert (failed requests / exceptions, evaluated every 15 min)" -ForegroundColor Cyan
AzX monitor action-group create -n $AG -g $RG --short-name dscc --action email owner $AlertEmail -o none
AzX extension add --name scheduled-query --only-show-errors
$q = "union requests, exceptions | where (itemType == 'request' and success == false) or itemType == 'exception'"
AzX monitor scheduled-query create -n alert-pipeline-errors -g $RG --scopes (az monitor app-insights component show --app $AI -g $RG --query id -o tsv) `
  --condition "count 'Errors' > 0" --condition-query Errors=$q --window-duration 15m --evaluation-frequency 15m `
  --severity 2 --action-groups (az monitor action-group show -n $AG -g $RG --query id -o tsv) `
  --description "Failed requests or exceptions in the last 15 minutes" -o none
Write-Host "Done. Confirm the e-mail subscription (check your inbox) so the alert can reach you." -ForegroundColor Green
