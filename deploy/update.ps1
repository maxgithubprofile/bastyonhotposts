<#
  Сборка и публикация на своём сервере с IIS (вариант B).

    powershell -ExecutionPolicy Bypass -File deploy\update.ps1 -SiteRoot C:\inetpub\bastyonhotposts

  Порядок: npm run build -> npm run check -> копия dist в "<SiteRoot>.new"
  (+ deploy\iis\web.config) -> переименование: SiteRoot -> .old, .new -> SiteRoot.
  Если build или check упали, сайт не трогается. Если IIS держит папку и
  переименовать не удалось, файлы досинхронизируются robocopy /MIR
  (не атомарно, но сайт не остаётся пустым).

  Расписание: deploy\register-task.ps1. Переменные окружения SITE_URL, PROXIES
  читает сам build.
#>
param(
  [Parameter(Mandatory = $true)][string]$SiteRoot,
  [int]$MinPosts = 20,
  [string]$LogFile = '',
  [switch]$SkipBuild  # опубликовать уже готовый dist без сборки
)
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$SiteRoot = [System.IO.Path]::GetFullPath($SiteRoot)
$New = "$SiteRoot.new"
$Old = "$SiteRoot.old"

function Write-Log([string]$Text) {
  $line = '{0:yyyy-MM-ddTHH:mm:ss} {1}' -f (Get-Date), $Text
  Write-Output $line
  if ($LogFile) { Add-Content -Path $LogFile -Value $line -Encoding utf8 }
}

function Invoke-Npm([string[]]$NpmArgs) {
  & npm.cmd @NpmArgs
  if ($LASTEXITCODE -ne 0) { throw "npm $($NpmArgs -join ' ') завершился с кодом $LASTEXITCODE" }
}

# Не запускать две сборки одновременно.
$mutex = New-Object System.Threading.Mutex($false, 'Global\bastyonhotposts-update')
if (-not $mutex.WaitOne(0)) { Write-Log 'сборка уже идёт, выходим'; exit 0 }

try {
  Set-Location $Repo
  if (-not $SkipBuild) {
  Write-Log 'сборка'
  if (-not (Test-Path (Join-Path $Repo 'node_modules'))) { Invoke-Npm @('ci', '--omit=dev', '--no-audit', '--no-fund') }
  Invoke-Npm @('run', 'build')
  }
  Invoke-Npm @('run', 'check', '--', '--min', "$MinPosts")

  if (Test-Path $New) { Remove-Item $New -Recurse -Force }
  Copy-Item (Join-Path $Repo 'dist') $New -Recurse
  Copy-Item (Join-Path $Repo 'deploy\iis\web.config') (Join-Path $New 'web.config') -Force

  if (Test-Path $Old) { Remove-Item $Old -Recurse -Force }
  $swapped = $false
  try {
    if (Test-Path $SiteRoot) { Rename-Item $SiteRoot (Split-Path -Leaf $Old) }
    Rename-Item $New (Split-Path -Leaf $SiteRoot)
    $swapped = $true
  } catch {
    Write-Log "переименование не удалось ($($_.Exception.Message)), синхронизация robocopy"
    if ((-not (Test-Path $SiteRoot)) -and (Test-Path $Old)) { Rename-Item $Old (Split-Path -Leaf $SiteRoot) }
  }

  if ($swapped) {
    if (Test-Path $Old) { Remove-Item $Old -Recurse -Force -ErrorAction SilentlyContinue }
  } else {
    # Сначала новые файлы (картинки), потом HTML, в конце удаление лишнего.
    & robocopy $New $SiteRoot /E /XF *.html *.json /NFL /NDL /NJH /NJS /NP | Out-Null
    & robocopy $New $SiteRoot /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy завершился с кодом $LASTEXITCODE" }
    Remove-Item $New -Recurse -Force
  }
  Write-Log "опубликовано: $SiteRoot"
} catch {
  Write-Log "ОШИБКА: $($_.Exception.Message)"
  exit 1
} finally {
  $mutex.ReleaseMutex()
}
