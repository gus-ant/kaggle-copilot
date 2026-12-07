$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $Root "dist\firefox"
$ZipPath = Join-Path $Root "dist\kaggle-copilot-firefox.zip"

if (Test-Path $OutDir) {
  Remove-Item -Recurse -Force $OutDir
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $OutDir "sidepanel") | Out-Null

Copy-Item (Join-Path $Root "manifest.firefox.json") (Join-Path $OutDir "manifest.json")
Copy-Item (Join-Path $Root "background.js") (Join-Path $OutDir "background.js")
Copy-Item (Join-Path $Root "content.js") (Join-Path $OutDir "content.js")
Copy-Item (Join-Path $Root "styles.css") (Join-Path $OutDir "styles.css")
Copy-Item (Join-Path $Root "sidepanel\sidepanel.html") (Join-Path $OutDir "sidepanel\sidepanel.html")
Copy-Item (Join-Path $Root "sidepanel\sidepanel.js") (Join-Path $OutDir "sidepanel\sidepanel.js")

if (Test-Path $ZipPath) {
  Remove-Item -Force $ZipPath
}
Compress-Archive -Path "$OutDir\*" -DestinationPath $ZipPath

Write-Host "Build Firefox gerado em: $OutDir"
Write-Host "Pacote ZIP gerado em: $ZipPath"
