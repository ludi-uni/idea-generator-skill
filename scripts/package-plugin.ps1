[CmdletBinding()]
param(
  [string]$Version,
  [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$packageJsonPath = Join-Path $repositoryRoot 'package.json'
$packageMetadata = Get-Content -LiteralPath $packageJsonPath -Raw | ConvertFrom-Json
$sourceVersion = [string]$packageMetadata.version

if ([string]::IsNullOrWhiteSpace($sourceVersion) -or $sourceVersion -notmatch '^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$') {
  throw "package.json version must be a stable semantic version: $sourceVersion"
}
if (-not [string]::IsNullOrWhiteSpace($Version) -and $Version -ne $sourceVersion) {
  throw "Requested Plugin version $Version does not match package.json version $sourceVersion."
}
$resolvedVersion = $sourceVersion
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
  $OutputDirectory = Join-Path $repositoryRoot 'dist'
}
$resolvedOutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)

Add-Type -AssemblyName System.IO.Compression

$temporaryRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) "idea-generator-plugin-package-$([guid]::NewGuid())"))
$standaloneOutput = Join-Path $temporaryRoot 'standalone-output'
$standaloneExpansion = Join-Path $temporaryRoot 'standalone-expansion'
$pluginRoot = Join-Path $temporaryRoot 'idea-generator-plugin'
$pluginSkillRoot = Join-Path $pluginRoot 'skills/idea-generator'
$candidateArchive = Join-Path $temporaryRoot 'idea-generator-plugin-candidate.zip'
$primaryError = $null
$cleanupErrors = @()

function Assert-SafeTemporaryRoot {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,
    [Parameter(Mandatory = $true)]
    [string]$Prefix
  )

  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  if (-not $tempRoot.EndsWith([IO.Path]::DirectorySeparatorChar)) {
    $tempRoot += [IO.Path]::DirectorySeparatorChar
  }
  $resolved = [IO.Path]::GetFullPath($Path)
  if (-not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing unsafe temporary path: $resolved"
  }
  if (-not [IO.Path]::GetFileName($resolved).StartsWith($Prefix, [StringComparison]::Ordinal)) {
    throw "Refusing unexpected temporary path: $resolved"
  }
  return $resolved
}

function Invoke-PluginTreeValidation {
  param(
    [Parameter(Mandatory = $true)]
    [string]$PluginRoot
  )

  & node (Join-Path $repositoryRoot 'scripts/validate-plugin.mjs') $PluginRoot '--source-root' $repositoryRoot
  if ($LASTEXITCODE -ne 0) { throw 'Plugin tree validation failed.' }
}

function New-DeterministicPluginArchive {
  param(
    [Parameter(Mandatory = $true)]
    [string]$SourceRoot,
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath
  )

  $resolvedSourceRoot = [IO.Path]::GetFullPath($SourceRoot)
  $resolvedArchivePath = [IO.Path]::GetFullPath($ArchivePath)
  $fileStream = $null
  $archive = $null
  try {
    $fileStream = [IO.File]::Open($resolvedArchivePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    $archive = [IO.Compression.ZipArchive]::new($fileStream, [IO.Compression.ZipArchiveMode]::Create, $false)
    $fixedTimestamp = [DateTimeOffset]::new(1980, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
    $files = @(Get-ChildItem -LiteralPath $resolvedSourceRoot -Recurse -File -Force | Sort-Object {
      [IO.Path]::GetRelativePath($resolvedSourceRoot, $_.FullName).Replace('\', '/')
    })
    foreach ($file in $files) {
      $relative = [IO.Path]::GetRelativePath($resolvedSourceRoot, $file.FullName).Replace('\', '/')
      $entry = $archive.CreateEntry("idea-generator-plugin/$relative", [IO.Compression.CompressionLevel]::Optimal)
      $entry.LastWriteTime = $fixedTimestamp
      $input = $null
      $output = $null
      try {
        $input = [IO.File]::OpenRead($file.FullName)
        $output = $entry.Open()
        $input.CopyTo($output)
      }
      finally {
        if ($null -ne $output) { $output.Dispose() }
        if ($null -ne $input) { $input.Dispose() }
      }
    }
  }
  finally {
    if ($null -ne $archive) { $archive.Dispose() }
    if ($null -ne $fileStream) { $fileStream.Dispose() }
  }
}

try {
  $safeTemporaryRoot = Assert-SafeTemporaryRoot -Path $temporaryRoot -Prefix 'idea-generator-plugin-package-'
  [void][IO.Directory]::CreateDirectory($safeTemporaryRoot)

  & (Join-Path $repositoryRoot 'scripts/package.ps1') -Version $resolvedVersion -OutputDirectory $standaloneOutput
  if ($LASTEXITCODE -ne 0) { throw 'Standalone Skill packaging failed.' }
  $standaloneArchive = Join-Path $standaloneOutput "idea-generator-v$resolvedVersion.zip"
  if (-not [IO.File]::Exists($standaloneArchive)) { throw "Standalone Skill archive was not created: $standaloneArchive" }

  [void][IO.Directory]::CreateDirectory($standaloneExpansion)
  Expand-Archive -LiteralPath $standaloneArchive -DestinationPath $standaloneExpansion -Force
  $standaloneSkillRoot = Join-Path $standaloneExpansion 'idea-generator'
  if (-not [IO.Directory]::Exists($standaloneSkillRoot)) { throw 'Standalone archive did not contain idea-generator/.' }

  [void][IO.Directory]::CreateDirectory((Join-Path $pluginRoot '.codex-plugin'))
  [void][IO.Directory]::CreateDirectory($pluginSkillRoot)
  foreach ($entry in (Get-ChildItem -LiteralPath $standaloneSkillRoot -Force)) {
    Copy-Item -LiteralPath $entry.FullName -Destination $pluginSkillRoot -Recurse -Force
  }

  $manifest = [ordered]@{
    name = 'idea-generator'
    version = $resolvedVersion
    description = 'Generate ideas through decomposition, crossbreeding, and mutation while preserving constraints and locks.'
    author = [ordered]@{ name = 'Ludi Lab' }
    repository = 'https://github.com/ludi-uni/idea-generator-skill'
    license = 'MIT'
    skills = './skills/'
    interface = [ordered]@{
      displayName = 'Idea Generator'
      shortDescription = 'Crossbreed ideas creatively'
      longDescription = 'Generate ideas by decomposing concepts into Idea DNA, crossbreeding and mutating them while preserving explicit constraints and locks.'
      developerName = 'Ludi Lab'
      category = 'Creativity'
      composerIcon = './skills/idea-generator/assets/icon.svg'
      logo = './skills/idea-generator/assets/icon.svg'
    }
  }
  $manifestJson = ($manifest | ConvertTo-Json -Depth 10) + [Environment]::NewLine
  [IO.File]::WriteAllText(
    (Join-Path $pluginRoot '.codex-plugin/plugin.json'),
    $manifestJson,
    [Text.UTF8Encoding]::new($false)
  )

  Invoke-PluginTreeValidation -PluginRoot $pluginRoot
  New-DeterministicPluginArchive -SourceRoot $pluginRoot -ArchivePath $candidateArchive
  & (Join-Path $repositoryRoot 'scripts/validate-plugin-archive.ps1') -ArchivePath $candidateArchive -SourceRoot $repositoryRoot
  if ($LASTEXITCODE -ne 0) { throw 'Plugin archive validation failed.' }

  [void][IO.Directory]::CreateDirectory($resolvedOutputDirectory)
  $finalPluginRoot = Join-Path $resolvedOutputDirectory 'idea-generator-plugin'
  $finalArchive = Join-Path $resolvedOutputDirectory "idea-generator-plugin-v$resolvedVersion.zip"
  if ([IO.Directory]::Exists($finalPluginRoot)) { Remove-Item -LiteralPath $finalPluginRoot -Recurse -Force }
  if ([IO.File]::Exists($finalArchive)) { Remove-Item -LiteralPath $finalArchive -Force }
  Move-Item -LiteralPath $pluginRoot -Destination $finalPluginRoot
  Move-Item -LiteralPath $candidateArchive -Destination $finalArchive
  Write-Output $finalPluginRoot
  Write-Output $finalArchive
}
catch {
  $primaryError = $_
}
finally {
  try {
    $safeTemporaryRoot = Assert-SafeTemporaryRoot -Path $temporaryRoot -Prefix 'idea-generator-plugin-package-'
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
