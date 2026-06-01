# Updates backend/.env with a full MongoDB connection string.
param(
    [Parameter(Mandatory=$true)]
    [string]$MongoDbUri,

    [string]$EnvFile = "backend\.env"
)

if ($MongoDbUri -notmatch '^mongodb(\+srv)?:\/\/') {
    throw "MongoDbUri must start with mongodb:// or mongodb+srv://"
}

$envDir = Split-Path -Path $EnvFile -Parent
if ($envDir -and -not (Test-Path -Path $envDir)) {
    throw "Directory does not exist: $envDir"
}

if (-not (Test-Path -Path $EnvFile)) {
    $exampleFile = Join-Path -Path $envDir -ChildPath "env.example"
    if ($envDir -and (Test-Path -Path $exampleFile)) {
        Copy-Item -Path $exampleFile -Destination $EnvFile
    } else {
        New-Item -Path $EnvFile -ItemType File -Force | Out-Null
    }
}

$envContent = Get-Content -Path $EnvFile -Raw
if ($envContent -match '(?m)^MONGODB_URI=') {
    $replacement = "MONGODB_URI=$MongoDbUri"
    $newContent = [regex]::Replace($envContent, '(?m)^MONGODB_URI=.*$', { param($match) $replacement })
} else {
    if ($envContent.Length -gt 0 -and -not $envContent.EndsWith("`n")) {
        $envContent += "`r`n"
    }
    $newContent = $envContent + "MONGODB_URI=$MongoDbUri`r`n"
}

Set-Content -Path $EnvFile -Value $newContent -NoNewline

$redactedUri = $MongoDbUri -replace '^(mongodb(?:\+srv)?:\/\/)([^:@\/]+):([^@\/]+)@', '$1$2:<password>@'

Write-Host "Updated MONGODB_URI in $EnvFile" -ForegroundColor Green
Write-Host $redactedUri -ForegroundColor Gray
Write-Host "Restart the backend with: cd backend; npm run dev" -ForegroundColor Yellow
