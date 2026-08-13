[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ArchivePath,
  [Parameter(Mandatory = $true)]
  [string]$SourceRoot
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$resolvedArchive = [IO.Path]::GetFullPath($ArchivePath)
$resolvedSourceRoot = [IO.Path]::GetFullPath($SourceRoot)

if (-not [IO.File]::Exists($resolvedArchive)) {
  throw "Plugin archive does not exist: $resolvedArchive"
}
if (-not [IO.Directory]::Exists($resolvedSourceRoot)) {
  throw "Plugin source root does not exist: $resolvedSourceRoot"
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.ZipFile

$temporaryRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) "idea-generator-plugin-archive-expand-$([guid]::NewGuid())"))
$primaryError = $null
$cleanupErrors = @()
$archive = $null

function Assert-SafeTemporaryRoot {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path
  )

  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  if (-not $tempRoot.EndsWith([IO.Path]::DirectorySeparatorChar)) {
    $tempRoot += [IO.Path]::DirectorySeparatorChar
  }
  $resolved = [IO.Path]::GetFullPath($Path)
  if (-not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing unsafe temporary path: $resolved"
  }
  if (-not [IO.Path]::GetFileName($resolved).StartsWith('idea-generator-plugin-archive-expand-', [StringComparison]::Ordinal)) {
    throw "Refusing unexpected temporary path: $resolved"
  }
  return $resolved
}

function Assert-SafeArchiveEntryName {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Name
  )

  if ([string]::IsNullOrWhiteSpace($Name)) { throw 'Archive contains an empty entry name.' }
  $normalized = $Name.Replace('\', '/')
  if ($normalized.StartsWith('/') -or $normalized -match '^[A-Za-z]:/' -or $normalized.StartsWith('//')) {
    throw "Archive contains an absolute path: $Name"
  }
  if ($normalized -notmatch '^idea-generator-plugin/') {
    throw "Archive must contain exactly one Plugin root named idea-generator-plugin: $Name"
  }
  $parts = $normalized.Split('/')
  if ($parts.Count -lt 2 -or ($parts | Where-Object { [string]::IsNullOrEmpty($_) -or $_ -eq '.' -or $_ -eq '..' }).Count -gt 0) {
    throw "Archive contains an invalid relative path: $Name"
  }
  $forbiddenRules = @(
    @{ Label = 'MCP configuration'; Pattern = '(?:^|/)\.mcp\.json$' }
    @{ Label = 'App configuration'; Pattern = '(?:^|/)\.app\.json$' }
    @{ Label = 'App directory'; Pattern = '(?:^|/)apps(?:/|$)' }
    @{ Label = 'MCP server path'; Pattern = '(?:^|/)(?:mcp|mcp-server|mcp-servers)(?:/|$)' }
    @{ Label = 'Git metadata'; Pattern = '(?:^|/)\.git(?:/|$)' }
    @{ Label = 'development tree'; Pattern = '(?:^|/)(?:node_modules|coverage|cache|tmp|temp|dist)(?:/|$)' }
    @{ Label = 'environment file'; Pattern = '(?:^|/)\.env(?:[./_-]|$)' }
    @{ Label = 'credential file'; Pattern = '(?:^|/)(?:credentials?|secrets?|tokens?)(?:[./_-]|$)' }
  )
  foreach ($rule in $forbiddenRules) {
    if ($normalized -match $rule.Pattern) { throw "Archive contains forbidden $($rule.Label): $Name" }
  }
  return $normalized
}

try {
  $archive = [IO.Compression.ZipFile]::OpenRead($resolvedArchive)
  $entryNames = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  $topLevels = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  if ($archive.Entries.Count -eq 0) { throw 'Plugin archive must contain at least one file entry.' }

  foreach ($entry in $archive.Entries) {
    $normalized = Assert-SafeArchiveEntryName -Name $entry.FullName
    if (-not $entryNames.Add($normalized)) { throw "Archive contains a duplicate entry: $normalized" }
    [void]$topLevels.Add($normalized.Split('/')[0])
    if ([string]::IsNullOrEmpty($entry.Name)) { throw "Archive contains a directory entry: $($entry.FullName)" }
  }
  if ($topLevels.Count -ne 1 -or -not $topLevels.Contains('idea-generator-plugin')) {
    throw 'Archive must contain exactly one Plugin root named idea-generator-plugin.'
  }
  $archive.Dispose()
  $archive = $null

  $safeTemporaryRoot = Assert-SafeTemporaryRoot -Path $temporaryRoot
  [void][IO.Directory]::CreateDirectory($safeTemporaryRoot)
  [IO.Compression.ZipFile]::ExtractToDirectory($resolvedArchive, $safeTemporaryRoot)
  $expandedPluginRoot = Join-Path $safeTemporaryRoot 'idea-generator-plugin'
  & node (Join-Path $repositoryRoot 'scripts/validate-plugin.mjs') $expandedPluginRoot '--source-root' $resolvedSourceRoot
  if ($LASTEXITCODE -ne 0) { throw 'Plugin archive tree validation failed.' }
}
catch {
  $primaryError = $_
}
finally {
  if ($null -ne $archive) {
    try { $archive.Dispose() } catch { $cleanupErrors += $_ }
  }
  try {
    $safeTemporaryRoot = Assert-SafeTemporaryRoot -Path $temporaryRoot
    if ([IO.Directory]::Exists($safeTemporaryRoot)) {
      Remove-Item -LiteralPath $safeTemporaryRoot -Recurse -Force
    }
  }
  catch { $cleanupErrors += $_ }
}

if ($null -ne $primaryError) {
  foreach ($cleanupError in $cleanupErrors) {
    Write-Warning "Additional cleanup failure: $($cleanupError.Exception.Message)"
  }
  throw $primaryError
}
if ($cleanupErrors.Count -gt 0) {
  $cleanupMessage = ($cleanupErrors | ForEach-Object { $_.Exception.Message }) -join '; '
  throw "Temporary cleanup failed: $cleanupMessage"
}

Write-Output "Plugin archive validation passed: $resolvedArchive"
