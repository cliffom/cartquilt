param([Parameter(Mandatory)][int]$ProcessId, [Parameter(Mandatory)][string]$Keys)
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
if (!$shell.AppActivate($ProcessId)) { throw "Could not activate Cartquilt (PID $ProcessId)" }
$shell.SendKeys($Keys)
