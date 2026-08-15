# Creates (or refreshes) the Windows desktop shortcut that launches the
# DeepSeek Harness desktop shell. The shortcut points at the workspace's
# electron.exe with this package as the app directory, so `dsh` (child
# process) and the web frontend dist resolve exactly as `pnpm desktop:dev`
# does. Re-running overwrites the previous shortcut in place.
#
# Usage:  powershell -ExecutionPolicy Bypass -File apps/desktop/install-shortcut.ps1 [-Name "DeepSeek Harness"]
param(
  [string]$Name = 'DeepSeek Harness'
)

$ErrorActionPreference = 'Stop'

$electronExe = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electronExe)) {
  throw "electron.exe not found at $electronExe — run 'pnpm install' in the repository first."
}

# The branded whale mark (generated from apps/web/public/favicon.svg by
# scripts/build-icon.mjs); re-run that script first when the favicon changes.
$iconPath = Join-Path $PSScriptRoot 'assets\icon.ico'
if (-not (Test-Path -LiteralPath $iconPath)) {
  throw "icon.ico not found at $iconPath — run 'pnpm --filter @deepseek-ai/dsh-desktop run build:icon' first."
}

$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop "$Name.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($lnkPath)
$shortcut.TargetPath = $electronExe
$shortcut.Arguments = '"' + $PSScriptRoot + '"'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.IconLocation = "$iconPath,0"
$shortcut.Description = 'DeepSeek Harness desktop shell'
$shortcut.Save()

Write-Output "Shortcut created: $lnkPath"
