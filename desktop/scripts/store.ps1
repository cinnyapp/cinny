$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

foreach ($name in 'CINNY_STORE_IDENTITY_NAME', 'CINNY_STORE_PUBLISHER', 'CINNY_STORE_PUBLISHER_DISPLAY_NAME') {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
        throw "Set $name to the value from Partner Center before building MSIX packages."
    }
}

$env:CINNY_UPDATE_PUBLIC_KEY = $null
$env:CSC_LINK = $null
$env:WIN_CSC_LINK = $null
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

Add-Type -AssemblyName System.Drawing
$assets = New-Item -ItemType Directory -Path build/appx -Force
$icon = [Drawing.Image]::FromFile((Resolve-Path build/icon.png).Path)
try {
    $sizes = @{
        StoreLogo = 50, 50
        Square44x44Logo = 44, 44
        Square150x150Logo = 150, 150
        Wide310x150Logo = 310, 150
    }
    foreach ($name in $sizes.Keys) {
        $width, $height = $sizes[$name]
        $tile = [Drawing.Bitmap]::new($width, $height)
        $graphics = [Drawing.Graphics]::FromImage($tile)
        try {
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.DrawImage($icon, ($width - $height) / 2, 0, $height, $height)
            $tile.Save((Join-Path $assets.FullName "$name.png"), [Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $graphics.Dispose()
            $tile.Dispose()
        }
    }
} finally {
    $icon.Dispose()
}

& .\node_modules\.bin\electron-builder.cmd --config builder.js --win appx --x64 --arm64 --publish never --config.directories.output=release/store
if ($LASTEXITCODE) { exit $LASTEXITCODE }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$version = (Get-Content -Raw ../package.json | ConvertFrom-Json).version
foreach ($arch in 'x64', 'arm64') {
    $path = Resolve-Path -LiteralPath "release/store/Cinny-$version-win-$arch.msix"
    $package = [IO.Compression.ZipFile]::OpenRead($path.Path)
    try {
        $reader = [IO.StreamReader]::new($package.GetEntry('AppxManifest.xml').Open())
        try {
            [xml]$manifest = $reader.ReadToEnd()
        } finally {
            $reader.Dispose()
        }
        $identity = $manifest.Package.Identity
        if ($identity.Name -cne $env:CINNY_STORE_IDENTITY_NAME -or
            $identity.Publisher -cne $env:CINNY_STORE_PUBLISHER -or
            $manifest.Package.Properties.PublisherDisplayName -cne $env:CINNY_STORE_PUBLISHER_DISPLAY_NAME -or
            $identity.ProcessorArchitecture -cne $arch -or $identity.Version -cne "$version.0") {
            throw "Unexpected Microsoft Store identity, architecture or version in $path"
        }
        if ($package.GetEntry('app/resources/app-update.yml') -or $package.GetEntry('AppxSignature.p7x')) {
            throw "Unexpected updater configuration or signature in $path"
        }
    } finally {
        $package.Dispose()
    }
}
