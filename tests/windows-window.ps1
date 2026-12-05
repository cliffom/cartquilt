param(
    [Parameter(Mandatory)][int]$ProcessId,
    [Parameter(Mandatory, ParameterSetName='Keyboard')][string]$Keys,
    [Parameter(Mandatory, ParameterSetName='Prompt')][string]$Button,
    [Parameter(Mandatory, ParameterSetName='Launch')][switch]$CloseLauncher
)
$ErrorActionPreference = 'Stop'
if ($Keys) {
    $shell = New-Object -ComObject WScript.Shell
    if (!$shell.AppActivate($ProcessId)) { throw "Could not activate Cartquilt (PID $ProcessId)" }
    $shell.SendKeys($Keys)
    return
}

# Look only inside this process's owned dialog. The button caption is part
# of the native interaction being tested.
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName UIAutomationClient
$automation = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$processCondition = [System.Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $ProcessId)
if ($CloseLauncher) {
    $launch = [System.Windows.Automation.PropertyCondition]::new($automation::NameProperty, ('Open Project' + [char]0x2026))
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 30) {
        foreach ($window in $automation::RootElement.FindAll($scope::Children, $processCondition)) {
            if ($window.Current.Name -eq 'Cartquilt' -and $null -ne $window.FindFirst($scope::Descendants,$launch)) {
                if (!(Get-Process -Id $ProcessId).CloseMainWindow()) { throw 'CloseMainWindow failed' }
                return
            }
        }
        Start-Sleep -Milliseconds 200
    }
    throw 'Packaged application did not render the project launcher.'
}
$nameCondition = [System.Windows.Automation.PropertyCondition]::new($automation::NameProperty, $Button)
$timer = [Diagnostics.Stopwatch]::StartNew()
while ($timer.Elapsed.TotalSeconds -lt 10) {
    foreach ($window in $automation::RootElement.FindAll($scope::Children, $processCondition)) {
        if ($window.Current.Name -ne 'Unsaved changes') { continue }
        $control = $window.FindFirst($scope::Descendants, $nameCondition)
        if ($null -ne $control) {
            $control.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
            return
        }
    }
    Start-Sleep -Milliseconds 100
}
throw "Cartquilt did not show the native '$Button' choice."
