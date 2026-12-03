<# Deletes EVERYTHING in the project resource group and prints the proof the assignment asks for
   (screenshot this output). Run after the defence - resources still active 48 h later cost -1 point. #>
param([Parameter(Mandatory)][string]$Team, [switch]$Yes)
$RG = "rg-projet-$Team"
if (-not $Yes -and (Read-Host "DELETE resource group $RG and everything in it? (type $RG)") -ne $RG) { return }
az group delete -n $RG --yes
Write-Host "`n--- Proof of deletion (screenshot) ---" -ForegroundColor Cyan
"az group exists -n $RG  ->  " + (az group exists -n $RG)
az group list -o table
Write-Host "Check there is no leftover DefaultResourceGroup-* / NetworkWatcherRG group. Delete with: az group delete -n <name> --yes"
Write-Host "Also: delete the GHCR package (GitHub > Packages) and the federated credential is gone with the group."
