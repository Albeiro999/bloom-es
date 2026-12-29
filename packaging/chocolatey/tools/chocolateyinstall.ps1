$ErrorActionPreference = 'Stop'

$packageArgs = @{
  packageName    = $env:ChocolateyPackageName
  fileType       = 'exe'
  url64bit       = 'https://github.com/Albeiro999/bloom-es/releases/download/v4.0.0/Bloom-Plus_4.0.0_x64-setup.exe'
  checksum64     = 'REEMPLAZAR_SHA256_X64'
  checksumType64 = 'sha256'
  silentArgs     = '/S'
  validExitCodes = @(0)
}

Install-ChocolateyPackage @packageArgs
