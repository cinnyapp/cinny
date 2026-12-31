param([Parameter(Mandatory)][string]$Bundle)

$ErrorActionPreference = 'Stop'
$mode = $env:CINNY_STORE_SUBMISSION
if ($mode -cnotin 'draft', 'automatic') {
    throw 'Store submission requires draft or automatic mode.'
}

foreach ($name in 'CINNY_STORE_PRODUCT_ID', 'CINNY_STORE_IDENTITY_NAME', 'AZURE_AD_TENANT_ID',
    'AZURE_AD_APPLICATION_CLIENT_ID', 'AZURE_AD_APPLICATION_SECRET', 'SELLER_ID') {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
        throw "Missing Microsoft Store setting $name"
    }
}

$path = (Resolve-Path -LiteralPath $Bundle).Path
$product = $env:CINNY_STORE_PRODUCT_ID
msstore reconfigure --tenantId $env:AZURE_AD_TENANT_ID --sellerId $env:SELLER_ID `
    --clientId $env:AZURE_AD_APPLICATION_CLIENT_ID --clientSecret $env:AZURE_AD_APPLICATION_SECRET
if ($LASTEXITCODE) { throw 'Microsoft Store authentication failed.' }

$response = msstore apps get $product
if ($LASTEXITCODE) { throw 'Could not retrieve the Microsoft Store product.' }
$app = $response | ConvertFrom-Json
if ($app.id -ne $product -or $app.packageIdentityName -cne $env:CINNY_STORE_IDENTITY_NAME) {
    throw 'The Store product does not match the configured Cinny package identity.'
}
if (!$app.lastPublishedApplicationSubmission.id) {
    throw 'Publish the first version in Partner Center before automating updates.'
}
if ($app.pendingApplicationSubmission) {
    throw 'Resolve the pending submission in Partner Center before submitting another update.'
}

$options = @('--appId', $product, '--replacePackages')
if ($mode -ceq 'draft') { $options += '--noCommit' }
msstore publish $path @options
if ($LASTEXITCODE) { throw 'Microsoft Store submission failed.' }
