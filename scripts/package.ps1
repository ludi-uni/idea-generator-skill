[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\z')]
  [string]$Version,
  [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
  $OutputDirectory = Join-Path $repositoryRoot 'dist'
}

$releaseFiles = @(
  'LICENSE'
  'README.md'
  'SKILL.md'
  'agents/openai.yaml'
  'assets/icon.svg'
  'examples/high.md'
  'examples/low.md'
  'examples/medium.md'
  'references/examples.md'
  'references/generation-rules.md'
  'references/mutation-rules.md'
  'references/output-format.md'
)

$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if (-not $tempRoot.EndsWith([IO.Path]::DirectorySeparatorChar)) {
  $tempRoot += [IO.Path]::DirectorySeparatorChar
}

function Assert-SafeTemporaryRoot {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,
    [Parameter(Mandatory = $true)]
    [string]$NamePrefix
  )

  $resolved = [IO.Path]::GetFullPath($Path)
  $isContained = $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)
  $hasExpectedName = [IO.Path]::GetFileName($resolved).StartsWith($NamePrefix, [StringComparison]::Ordinal)
  if (-not $isContained -or -not $hasExpectedName) {
    throw "Refusing unsafe temporary path: $resolved"
  }
  return $resolved
}

function Assert-SafeTemporaryArchive {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,
    [Parameter(Mandatory = $true)]
    [string]$OutputRoot,
    [Parameter(Mandatory = $true)]
    [string]$ExpectedName
  )

  $resolved = [IO.Path]::GetFullPath($Path)
  $normalizedOutputRoot = [IO.Path]::GetFullPath($OutputRoot)
  if (-not $normalizedOutputRoot.EndsWith([IO.Path]::DirectorySeparatorChar)) {
    $normalizedOutputRoot += [IO.Path]::DirectorySeparatorChar
  }
  $isContained = $resolved.StartsWith($normalizedOutputRoot, [StringComparison]::OrdinalIgnoreCase)
  $hasExpectedName = [IO.Path]::GetFileName($resolved).Equals($ExpectedName, [StringComparison]::Ordinal)
  if (-not $isContained -or -not $hasExpectedName) {
    throw "Refusing unsafe temporary archive path: $resolved"
  }
  return $resolved
}

function Invoke-SkillValidation {
  param(
    [Parameter(Mandatory = $true)]
    [string]$SkillRoot,
    [Parameter(Mandatory = $true)]
    [ValidateSet('source', 'package')]
    [string]$Mode
  )

  & node (Join-Path $repositoryRoot 'scripts/validate.mjs') $SkillRoot '--mode' $Mode
  if ($LASTEXITCODE -ne 0) {
    throw "Skill validation failed in $Mode mode."
  }
}

$stagingRoot = $null
$expansionRoot = $null
$candidateArchive = $null
$candidateArchiveName = $null
$completedArchivePath = $null
$primaryError = $null
$cleanupErrors = @()

try {
  Invoke-SkillValidation -SkillRoot $repositoryRoot -Mode 'source'

  $stagingName = "idea-generator-package-$([guid]::NewGuid())"
  $stagingRoot = Assert-SafeTemporaryRoot -Path (Join-Path $tempRoot $stagingName) -NamePrefix 'idea-generator-package-'
  $stagedSkillRoot = Join-Path $stagingRoot 'idea-generator'
  [void][IO.Directory]::CreateDirectory($stagedSkillRoot)

  foreach ($relativePath in $releaseFiles) {
    $source = Join-Path $repositoryRoot $relativePath
    $destination = Join-Path $stagedSkillRoot $relativePath
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination))
    Copy-Item -LiteralPath $source -Destination $destination
  }

  Invoke-SkillValidation -SkillRoot $stagedSkillRoot -Mode 'package'

  $resolvedOutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
  [void][IO.Directory]::CreateDirectory($resolvedOutputDirectory)
  $zipPath = [IO.Path]::GetFullPath((Join-Path $resolvedOutputDirectory "idea-generator-v$Version.zip"))
  $candidateArchiveName = "idea-generator-v$Version-candidate-$([guid]::NewGuid()).zip"
  $candidateArchive = Assert-SafeTemporaryArchive `
    -Path (Join-Path $resolvedOutputDirectory $candidateArchiveName) `
    -OutputRoot $resolvedOutputDirectory `
    -ExpectedName $candidateArchiveName
  Compress-Archive -LiteralPath $stagedSkillRoot -DestinationPath $candidateArchive -CompressionLevel Optimal

  $expansionName = "idea-generator-expand-$([guid]::NewGuid())"
  $expansionRoot = Assert-SafeTemporaryRoot -Path (Join-Path $tempRoot $expansionName) -NamePrefix 'idea-generator-expand-'
  [void][IO.Directory]::CreateDirectory($expansionRoot)
  Expand-Archive -LiteralPath $candidateArchive -DestinationPath $expansionRoot -Force

  Invoke-SkillValidation -SkillRoot (Join-Path $expansionRoot 'idea-generator') -Mode 'package'
  [IO.File]::Move($candidateArchive, $zipPath, $true)
  $candidateArchive = $null
  $completedArchivePath = $zipPath
}
catch {
  $primaryError = $_
}
finally {
  if ($null -ne $stagingRoot) {
    try {
      $safeStagingRoot = Assert-SafeTemporaryRoot -Path $stagingRoot -NamePrefix 'idea-generator-package-'
      if (Test-Path -LiteralPath $safeStagingRoot) {
        Remove-Item -LiteralPath $safeStagingRoot -Recurse -Force
      }
    }
    catch {
      $cleanupErrors += $_
    }
  }
  if ($null -ne $expansionRoot) {
    try {
      $safeExpansionRoot = Assert-SafeTemporaryRoot -Path $expansionRoot -NamePrefix 'idea-generator-expand-'
      if (Test-Path -LiteralPath $safeExpansionRoot) {
        Remove-Item -LiteralPath $safeExpansionRoot -Recurse -Force
      }
    }
    catch {
      $cleanupErrors += $_
    }
  }
  if ($null -ne $candidateArchive) {
    try {
      $safeCandidateArchive = Assert-SafeTemporaryArchive `
        -Path $candidateArchive `
        -OutputRoot $resolvedOutputDirectory `
        -ExpectedName $candidateArchiveName
      if (Test-Path -LiteralPath $safeCandidateArchive) {
        Remove-Item -LiteralPath $safeCandidateArchive -Force
      }
    }
    catch {
      $cleanupErrors += $_
    }
  }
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

Write-Output $completedArchivePath
