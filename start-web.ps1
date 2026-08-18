$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 22 or newer is required."
}
if (Test-Path "dist/apps/portable/server.js") {
  & node "dist/apps/portable/server.js"
} else {
  & node --no-warnings --experimental-strip-types "apps/portable/server.ts"
}
