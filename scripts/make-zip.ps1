$src  = "D:\Claude Code\shopify-product-lister"
$dest = "D:\Claude Code\shopify-product-lister-code-v2.zip"

if (Test-Path $dest) { Remove-Item $dest }

$excludeDirs  = @('.venv','.git','node_modules','.next','__pycache__','.claude','.kiro')
$excludeFiles = @('.env','.env.local','service_account.json','tmp_b64.txt','tools/metafield_definitions.json','make-zip.ps1')
$excludeExt   = @('.pyc')

Add-Type -Assembly "System.IO.Compression.FileSystem"
$zip = [System.IO.Compression.ZipFile]::Open($dest, "Create")

Get-ChildItem -Path $src -Recurse -File | ForEach-Object {
  $rel   = $_.FullName.Substring($src.Length + 1)
  $parts = $rel -split [regex]::Escape([IO.Path]::DirectorySeparatorChar)
  $skip  = $false

  foreach ($p in $parts) {
    if ($excludeDirs -contains $p) { $skip = $true; break }
  }
  if ($excludeFiles -contains $_.Name) { $skip = $true }
  if ($excludeExt   -contains $_.Extension) { $skip = $true }
  if ($_.Name -match "^shopify-product-lister-code") { $skip = $true }

  if (-not $skip) {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel) | Out-Null
  }
}

$zip.Dispose()
$mb = [math]::Round((Get-Item $dest).Length / 1MB, 2)
Write-Host "Done: $dest ($mb MB)"
