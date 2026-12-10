# Stops and removes the Prelegal container.
$ErrorActionPreference = "Stop"
docker ps -aq --filter "name=^prelegal$" | ForEach-Object { docker rm -f $_ | Out-Null }
Write-Host "Prelegal stopped"
