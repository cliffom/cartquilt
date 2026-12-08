# Run in PowerShell 7 from the repository root on Windows x64.
param([Parameter(Mandatory)][string]$Tag, [string]$TestHostPath)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (!$IsWindows -or (go env GOARCH) -ne 'amd64') { throw 'Build on Windows x64.' }
if ($Tag -cnotmatch '\Av((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-preview\.([1-9]\d*))?\z') { throw 'Invalid release tag.' }
$version = $Matches[1]
$build = $Matches[2]
$desktop = (Resolve-Path cmd/cartquilt/desktop).Path
if (!$build) {
    [xml]$plist = Get-Content "$desktop/Info.plist" -Raw
    $keys = $plist.plist.dict.SelectNodes('key')
    $expected = ($keys | Where-Object InnerText -eq CFBundleShortVersionString).NextSibling.InnerText
    if ($version -ne $expected) { throw "Expected final version $expected" }
    $build = ($keys | Where-Object InnerText -eq CFBundleVersion).NextSibling.InnerText
}
$mcpVersionFlag = "-X cartquilt/internal/mcpserver.version=$($Tag.Substring(1))"
$updateFlags = "-X main.updateVersion=$($Tag.Substring(1))"
if ($env:CARTQUILT_UPDATE_PUBLIC_KEY) {
    if ($env:CARTQUILT_UPDATE_PUBLIC_KEY -cnotmatch '\A[A-Za-z0-9+/]{43}=\z') { throw 'Invalid update public key.' }
    $updateFlags += " -X main.updatePublicKey=$env:CARTQUILT_UPDATE_PUBLIC_KEY"
}
$fileVersion = "$version.$build"
foreach ($part in $fileVersion.Split('.')) { [void][uint16]::Parse($part) }
$wails = 'github.com/wailsapp/wails/v3'
$cli = "$wails/cmd/wails3@" + (go -C $desktop list -m -f '{{.Version}}' $wails)
$work = [System.IO.Directory]::CreateTempSubdirectory("Cartquilt").FullName
$resource = "$desktop/cartquilt_windows_amd64.syso"
if (Test-Path $resource) { throw "Resource file already exists at $resource" }
try {
    node scripts/desktop-bindings.mjs
    npm run build
    $icon = (Resolve-Path web/branding/cartquilt-512.png).Path
    go -C $desktop run $cli generate icons -input $icon -windowsfilename "$work/icon.ico" -macfilename "$work/icon.icns"
    @{fixed=@{file_version=$fileVersion; product_version=$fileVersion}; info=@{'0000'=@{
        ProductName='Cartquilt'; FileDescription='Cartquilt scene editor'; ProductVersion=$Tag; FileVersion=$fileVersion
    }}} | ConvertTo-Json -Depth 4 | Set-Content "$work/info.json" -Encoding utf8NoBOM
    go -C $desktop run $cli generate syso -arch amd64 -icon "$work/icon.ico" -manifest windows.manifest -info "$work/info.json" -out $resource
    go -C $desktop build -trimpath -tags production,release -ldflags "-H windowsgui $mcpVersionFlag $updateFlags" -o "$work/Cartquilt.exe" .
    # Compile the test-only host with the same manifest and native controls.
    if ($TestHostPath) {
        go -C $desktop build -trimpath -tags production,release,webviewtest -ldflags "-H windowsgui $mcpVersionFlag $updateFlags" -o $TestHostPath .
    }
    New-Item -Type Directory "$work/bin" | Out-Null
    go build -trimpath -tags release -ldflags $mcpVersionFlag -o "$work/bin/cartquilt.exe" ./cmd/cartquilt
    $output = New-Item -Force -Type Directory .local
    $name = "Cartquilt-$Tag-windows-x64.zip"
    Compress-Archive -Force -Path "$work/Cartquilt.exe", "$work/bin" -DestinationPath "$output/$name"
    $hash = (Get-FileHash "$output/$name" -Algorithm SHA256).Hash.ToLowerInvariant()
    [System.IO.File]::WriteAllText("$output/$name.sha256", "$hash  $name`n", [System.Text.Encoding]::ASCII)
} finally {
    Remove-Item $resource -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $work
}
