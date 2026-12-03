<# Step 0 - find the region to use. Requires: az login. Read-only, creates nothing.
   Rule from the assignment: the region must be in BOTH list 1 (allowed by policy) and list 2 (Flex Consumption). #>
$ErrorActionPreference = "Stop"
az account show --query "{subscription:name, id:id, tenant:tenantId, state:state}" -o table
Write-Host "`n[1] Regions allowed by policy on this subscription:" -ForegroundColor Cyan
az policy assignment list --disable-scope-strict-match `
  --query "[?contains(displayName,'region') || contains(displayName,'location')].parameters" -o json
Write-Host "`n[2] Regions supporting Functions Flex Consumption:" -ForegroundColor Cyan
az functionapp list-flexconsumption-locations --query "sort([].name)" -o tsv
Write-Host "`nPick ONE region present in both lists, then run deploy.ps1 -Location <region>." -ForegroundColor Yellow
Write-Host "Record your choice and justification in README.md (section 'Region choice') and docs/time-log.md."
