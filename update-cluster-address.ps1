# Builds a MongoDB Atlas URI from cluster details and writes it to backend/.env.
param(
    [Parameter(Mandatory=$true)]
    [string]$ClusterHost,

    [Parameter(Mandatory=$true)]
    [string]$Username,

    [Parameter(Mandatory=$true)]
    [string]$Password,

    [string]$Database = "mindmirror",

    [string]$EnvFile = "backend\.env"
)

if ($ClusterHost -notmatch '\.mongodb\.net$') {
    $ClusterHost = "cluster0.$ClusterHost.mongodb.net"
}

$usernameEncoded = [System.Uri]::EscapeDataString($Username)
$passwordEncoded = [System.Uri]::EscapeDataString($Password)
$databaseEncoded = [System.Uri]::EscapeDataString($Database)
$mongoDbUri = "mongodb+srv://$usernameEncoded`:$passwordEncoded@$ClusterHost/${databaseEncoded}?retryWrites=true&w=majority"

$updater = Join-Path -Path $PSScriptRoot -ChildPath "update-mongodb-env.ps1"
& $updater -MongoDbUri $mongoDbUri -EnvFile $EnvFile
