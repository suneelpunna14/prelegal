# Builds the Prelegal Docker image and starts it at http://localhost:8000.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

$Name = "prelegal"
# Remove any previous container; "not found" is expected and ignored.
docker ps -aq --filter "name=^$Name$" | ForEach-Object { docker rm -f $_ | Out-Null }

docker build -t $Name .
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$envFileArgs = @()
if (Test-Path ".env") { $envFileArgs = @("--env-file", ".env") }
docker run -d --name $Name -p 8000:8000 @envFileArgs $Name | Out-Null
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Wait until the server answers before reporting success.
for ($i = 0; $i -lt 30; $i++) {
    try {
        Invoke-WebRequest -Uri "http://localhost:8000/api/health" -UseBasicParsing -TimeoutSec 2 | Out-Null
        Write-Host "Prelegal is running at http://localhost:8000"
        exit 0
    } catch {
        Start-Sleep -Seconds 1
    }
}
Write-Error "Prelegal did not become healthy; see: docker logs $Name"
exit 1
