<#
  Регистрирует задание Планировщика Windows, которое раз в N часов запускает
  deploy\update.ps1. Запускать из PowerShell от администратора:

    powershell -ExecutionPolicy Bypass -File deploy\register-task.ps1 -SiteRoot C:\inetpub\bastyonhotposts

  Задание работает от SYSTEM, поэтому node и npm должны быть в системном PATH.
  Удалить: Unregister-ScheduledTask -TaskName BastyonHotPosts -Confirm:$false
#>
param(
  [Parameter(Mandatory = $true)][string]$SiteRoot,
  [int]$EveryHours = 3,
  [int]$MinPosts = 20,
  [string]$TaskName = 'BastyonHotPosts'
)
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'update.ps1'
$log = Join-Path (Split-Path -Parent $PSScriptRoot) 'update.log'

$arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -SiteRoot `"$SiteRoot`" -MinPosts $MinPosts -LogFile `"$log`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddMinutes(7) `
  -RepetitionInterval (New-TimeSpan -Hours $EveryHours) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 30) `
  -MultipleInstances IgnoreNew -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
  -Principal $principal -Force | Out-Null
Write-Output "Задание ${TaskName}: каждые $EveryHours ч, лог $log"
