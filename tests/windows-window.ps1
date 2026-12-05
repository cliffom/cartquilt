param(
    [Parameter(Mandatory)][int]$ProcessId,
    [Parameter(Mandatory, ParameterSetName='Action')][ValidateSet('Close','F5')][string]$Action,
    [Parameter(Mandatory, ParameterSetName='Prompt')][string]$Button,
    [Parameter(Mandatory, ParameterSetName='Launch')][switch]$CloseLauncher
)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WindowMessages {
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr key, IntPtr flags);
}
'@
if ($Action) {
    $process = Get-Process -Id $ProcessId
    if ($Action -eq 'Close') {
        # Alt+F4 and the system menu both deliver WM_CLOSE to this window.
        if (!$process.CloseMainWindow()) { throw 'CloseMainWindow failed' }
    } else {
        if (![WindowMessages]::PostMessage($process.MainWindowHandle, 0x100, [IntPtr]0x74, [IntPtr]1)) { throw 'F5 keydown failed' }
        [void][WindowMessages]::PostMessage($process.MainWindowHandle, 0x101, [IntPtr]0x74, [IntPtr]0)
    }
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
        foreach ($control in $window.FindAll($scope::Descendants, $nameCondition)) {
            $invoke = $null
            if ($control.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
                $invoke.Invoke()
                return
            }
            # Wails v3.1 assigns TaskDialog custom IDs starting at 1000.
            # CCPushButton exposes its caption and HWND but no InvokePattern.
            # Use TDM_CLICK_BUTTON on its containing native dialog.
            if ($control.Current.ClassName -eq 'CCPushButton') {
                $dialog = [WindowMessages]::GetAncestor([IntPtr]$control.Current.NativeWindowHandle, 2)
                $id = if ($Button -eq 'Keep editing') {1000} else {1001}
                if (![WindowMessages]::PostMessage($dialog, 0x466, [IntPtr]$id, [IntPtr]::Zero)) { throw 'TDM_CLICK_BUTTON failed' }
                while ([WindowMessages]::IsWindow($dialog) -and $timer.Elapsed.TotalSeconds -lt 10) {Start-Sleep -Milliseconds 50}
                if ([WindowMessages]::IsWindow($dialog)) {throw "Native dialog remained open after '$Button'"}
                return
            }
        }
    }
    Start-Sleep -Milliseconds 100
}
foreach ($window in $automation::RootElement.FindAll($scope::Children, $processCondition)) {
    Write-Host "Window: $($window.Current.Name)"
    foreach ($control in $window.FindAll($scope::Descendants,[System.Windows.Automation.Condition]::TrueCondition)) {
        if ($control.Current.Name -eq $Button -or $control.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button) {Write-Host "Control: $($control.Current.Name) $($control.Current.ClassName) $($control.Current.NativeWindowHandle)"}
    }
}
throw "Cartquilt did not show the native '$Button' choice."
