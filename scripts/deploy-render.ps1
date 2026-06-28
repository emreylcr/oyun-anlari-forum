# Render deploy - API key'i chat'e yazma!
# PowerShell: $env:RENDER_API_KEY = "rnd_xxxxxxxx"
# Sonra: powershell -File scripts/deploy-render.ps1

$ErrorActionPreference = "Stop"
$apiKey = $env:RENDER_API_KEY
if (-not $apiKey) {
  Write-Host "HATA: RENDER_API_KEY ayarlanmamis." -ForegroundColor Red
  Write-Host 'Ornek: $env:RENDER_API_KEY = "rnd_..."' -ForegroundColor Yellow
  exit 1
}

$headers = @{
  Authorization = "Bearer $apiKey"
  "Content-Type" = "application/json"
  Accept = "application/json"
}

Write-Host "Render hesabi kontrol ediliyor..."
$owners = Invoke-RestMethod -Uri "https://api.render.com/v1/owners" -Headers $headers
$owner = $owners[0].owner
if (-not $owner) { $owner = $owners[0] }
$ownerId = $owner.id
Write-Host "Owner: $($owner.name) ($ownerId)"

$body = @{
  type = "blueprint"
  name = "oyun-anlari-forum"
  ownerId = $ownerId
  repo = "https://github.com/emreylcr/oyun-anlari-forum"
  branch = "main"
} | ConvertTo-Json

Write-Host "Blueprint deploy baslatiliyor..."
try {
  $result = Invoke-RestMethod -Method Post -Uri "https://api.render.com/v1/blueprints" -Headers $headers -Body $body
  Write-Host "Basarili! Render Dashboard'dan durumu takip et." -ForegroundColor Green
  $result | ConvertTo-Json -Depth 5
} catch {
  Write-Host "Blueprint API basarisiz, web service olusturuluyor..." -ForegroundColor Yellow
  $jwt = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
  $svcBody = @{
    type = "web_service"
    name = "oyun-anlari-forum"
    ownerId = $ownerId
    repo = "https://github.com/emreylcr/oyun-anlari-forum"
    branch = "main"
    envVars = @(
      @{ key = "NODE_ENV"; value = "production" }
      @{ key = "JWT_SECRET"; value = $jwt }
    )
    serviceDetails = @{
      env = "node"
      plan = "free"
      region = "frankfurt"
      healthCheckPath = "/"
      envSpecificDetails = @{
        buildCommand = "npm install"
        startCommand = "npm start"
      }
    }
  } | ConvertTo-Json -Depth 6

  $svc = Invoke-RestMethod -Method Post -Uri "https://api.render.com/v1/services" -Headers $headers -Body $svcBody
  Write-Host "Servis olusturuldu!" -ForegroundColor Green
  $svc | ConvertTo-Json -Depth 5
}
