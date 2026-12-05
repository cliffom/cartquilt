param(
    [Parameter(Mandatory)][int]$ProcessId,
    [Parameter(Mandatory, ParameterSetName='Action')][ValidateSet('Close','F5','Undo','Redo')][string]$Action,
    [Parameter(Mandatory, ParameterSetName='Popup')][string]$PopupItem,
    [Parameter(Mandatory, ParameterSetName='Prompt')][string]$Button,
    [Parameter(Mandatory, ParameterSetName='Folder')][string]$SelectFolder,
    [Parameter(Mandatory, ParameterSetName='Launch')][switch]$CloseLauncher
)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WindowMessages {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr hwnd, int id);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr param, string text);
    [DllImport("user32.dll", EntryPoint="SendMessageW")] public static extern IntPtr MenuMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
    public delegate bool EnumChild(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumChild callback, IntPtr data);
    [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr hwnd);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, System.Text.StringBuilder cls, int max);
    public static IntPtr FolderEdit(IntPtr dialog) {
        IntPtr edit = IntPtr.Zero;
        EnumChildWindows(dialog, delegate(IntPtr hwnd, IntPtr data) {
            int id = GetDlgCtrlID(hwnd);
            var cls = new System.Text.StringBuilder(100);
            GetClassName(hwnd, cls, cls.Capacity);
            if (id == 0x47c) edit = FindWindowEx(hwnd, IntPtr.Zero, "Edit", null);
            if (id == 0x480 && cls.ToString() == "Edit") edit = hwnd;
            return edit == IntPtr.Zero;
        }, IntPtr.Zero);
        return edit;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct MenuItemInfo {
        public uint size, mask, type, state, id;
        public IntPtr submenu, checkedBitmap, uncheckedBitmap, data, text;
        public uint length;
        public IntPtr bitmap;
    }
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern bool GetMenuItemInfo(IntPtr menu, uint item, bool byPosition, ref MenuItemInfo info);
    public static bool HasMenuIcon(IntPtr menu, uint position) {
        var item = new MenuItemInfo { size = (uint)Marshal.SizeOf(typeof(MenuItemInfo)), mask = 0x8 }; // MIIM_CHECKMARKS
        return GetMenuItemInfo(menu, position, true, ref item) && item.uncheckedBitmap != IntPtr.Zero;
    }
    [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr menu, int position);
    [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr menu, int position);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetMenuString(IntPtr menu, uint pos, System.Text.StringBuilder text, int max, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr key, IntPtr flags);
}
'@
if ($PopupItem) {
    # A standard Win32 popup owns an HMENU. Read the active popup rather than
    # relying on the UI Automation provider for dialogs or the main menu bar.
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 10) {
        $popup = [WindowMessages]::FindWindow('#32768', $null)
        [uint32]$owner = 0
        [void][WindowMessages]::GetWindowThreadProcessId($popup, [ref]$owner)
        if ($owner -ne $ProcessId) { Start-Sleep -Milliseconds 100; continue }
        $menu = [WindowMessages]::MenuMessage($popup, 0x1e1, [IntPtr]::Zero, [IntPtr]::Zero) # MN_GETHMENU
        for ($i=0; $i -lt [WindowMessages]::GetMenuItemCount($menu); $i++) {
            $label = [Text.StringBuilder]::new(128)
            [void][WindowMessages]::GetMenuString($menu, $i, $label, 128, 0x400)
            if ($label.ToString().Replace('&','') -ne $PopupItem) { continue }
            # Drive the active modal menu loop so Windows delivers its ordinary
            # selection notification to the owner.
            if ($i -ne 0) { throw "Expected $PopupItem to be the first scene command" }
            $keys = @(0x28, 0x0d) # Select the first menu item and press Enter
            foreach ($key in $keys) {
                if (![WindowMessages]::PostMessage($popup, 0x100, [IntPtr]$key, [IntPtr]1)) { throw "Could not select $PopupItem" }
                [void][WindowMessages]::PostMessage($popup, 0x101, [IntPtr]$key, [IntPtr]0)
            }
            return
        }
        throw "The active native popup does not contain $PopupItem"
    }
    throw "No native popup appeared for $PopupItem"
}
if ($Action) {
    $process = Get-Process -Id $ProcessId
    if ($Action -eq 'Close') {
        # Alt+F4 and the system menu both deliver WM_CLOSE to this window.
        if (!$process.CloseMainWindow()) { throw 'CloseMainWindow failed' }
    } elseif ($Action -eq 'Undo' -or $Action -eq 'Redo') {
        $menu = [WindowMessages]::GetMenu($process.MainWindowHandle)
        for ($i=0; $i -lt [WindowMessages]::GetMenuItemCount($menu); $i++) {
            $sub = [WindowMessages]::GetSubMenu($menu, $i)
            for ($j=0; $j -lt [WindowMessages]::GetMenuItemCount($sub); $j++) {
                $label = [Text.StringBuilder]::new(128)
                [void][WindowMessages]::GetMenuString($sub, $j, $label, 128, 0x400)
                if (($label.ToString().Replace('&','') -split "`t")[0] -eq $Action) {
                    $id = [WindowMessages]::GetMenuItemID($sub, $j)
                    if (![WindowMessages]::PostMessage($process.MainWindowHandle, 0x111, [IntPtr][int]$id, [IntPtr]0)) { throw "Failed to select $Action" }
                    return
                }
            }
        }
        throw "No native menu command named $Action"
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
                $process = Get-Process -Id $ProcessId
                $file = [WindowMessages]::GetSubMenu([WindowMessages]::GetMenu($process.MainWindowHandle), 0)
                if ($file -eq [IntPtr]::Zero) { throw "Missing native File menu" }
                for ($i=0; $i -lt [WindowMessages]::GetMenuItemCount($file); $i++) {
                    $label = [Text.StringBuilder]::new(128)
                    $length = [WindowMessages]::GetMenuString($file, $i, $label, 128, 0x400)
                    if ($length -gt 0 -and ![WindowMessages]::HasMenuIcon($file, $i)) { throw "Missing File menu icon for $label" }
                }
                if (!$process.CloseMainWindow()) { throw 'CloseMainWindow failed' }
                return
            }
        }
        Start-Sleep -Milliseconds 200
    }
    throw 'Packaged application did not render the project launcher.'
}
if ($SelectFolder -or $Button -eq 'Cancel') {
    $title = 'Create or select an empty folder for your new project'
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 12) {
        $dialog = [WindowMessages]::FindWindow('#32770', $title)
        [uint32]$owner = 0
        [void][WindowMessages]::GetWindowThreadProcessId($dialog, [ref]$owner)
        if ($owner -ne $ProcessId) { Start-Sleep -Milliseconds 100; continue }
        if ($Button -eq 'Cancel') {
            if (![WindowMessages]::PostMessage($dialog, 0x10, [IntPtr]0, [IntPtr]0)) { throw 'Folder dialog close failed' }
            while ([WindowMessages]::IsWindow($dialog) -and $timer.Elapsed.TotalSeconds -lt 12) { Start-Sleep -Milliseconds 50 }
            if ([WindowMessages]::IsWindow($dialog)) { throw 'Folder picker did not close' }
            return
        }
        # The common item dialog hosts its filename edit in cmb13 (0x47c).
        $edit = [WindowMessages]::FolderEdit($dialog)
        if ($edit -eq [IntPtr]0) { throw 'Folder dialog path field unavailable' }
        if ([WindowMessages]::SendMessage($edit, 0xC, [IntPtr]0, $SelectFolder) -eq [IntPtr]0) { throw 'Cannot set folder path' }
        if (![WindowMessages]::PostMessage($dialog, 0x111, [IntPtr]1, [IntPtr]0)) { throw 'Folder selection failed' }
        # An absolute directory entered as text can navigate the picker into
        # that folder before Select Folder confirms the current directory.
        Start-Sleep -Milliseconds 500
        if ([WindowMessages]::IsWindow($dialog)) {
            [void][WindowMessages]::PostMessage($dialog, 0x111, [IntPtr]1, [IntPtr]0)
        }
        while ([WindowMessages]::IsWindow($dialog) -and $timer.Elapsed.TotalSeconds -lt 12) { Start-Sleep -Milliseconds 100 }
        if ([WindowMessages]::IsWindow($dialog)) { throw "Folder picker did not accept $SelectFolder" }
        return
    }
    foreach ($window in $automation::RootElement.FindAll($scope::Children, $processCondition)) {
        foreach ($control in $window.FindAll($scope::Descendants,[System.Windows.Automation.Condition]::TrueCondition)) {
            Write-Host "Control: $($control.Current.Name) $($control.Current.ClassName) $($control.Current.AutomationId)"
        }
    }
    throw 'New Project did not show its native folder picker.'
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
