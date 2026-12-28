# Prepares a published installer to be sent to Microsoft (see docs/WDSI.md). It sends nothing.
param([string]$Version)
$ErrorActionPreference = 'Stop'
$repo = 'Albeiro999/bloom-es'
$which = if ($Version) { "tags/v$Version" } else { 'latest' }
$release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/$which"
$asset = $release.assets | Where-Object { $_.name -like '*-setup.exe' } | Select-Object -First 1
if (-not $asset) { throw "$($release.tag_name) has no installer" }
$file = Join-Path $env:USERPROFILE "Downloads\$($asset.name)"
Invoke-WebRequest $asset.browser_download_url -OutFile $file -UseBasicParsing
$hash = (Get-FileHash $file -Algorithm SHA256).Hash
@"
Bloom Plus $($release.tag_name): open source (GPL-3.0) dock for Windows, built by GitHub Actions from public code.
Source and release: $($release.html_url)
SHA-256: $hash
The installer is an unsigned NSIS package made with Tauri. Please review it as a false positive.
"@ | Set-Clipboard
Write-Output "$file`nSHA-256: $hash`nThe text for the form is in the clipboard."
Start-Process 'https://www.microsoft.com/en-us/wdsi/filesubmission'
