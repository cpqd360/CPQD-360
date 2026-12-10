$ErrorActionPreference = "Stop"

$pocRoot = Split-Path -Parent $PSScriptRoot
$supabaseCli = Join-Path $pocRoot "node_modules\.bin\supabase.cmd"
if (-not (Test-Path -LiteralPath $supabaseCli)) {
  throw "Supabase CLI local não encontrada em node_modules/.bin. Não instale nada automaticamente."
}

$env:SUPABASE_TELEMETRY_DISABLED = "1"
$env:SUPABASE_NO_UPDATE_NOTIFIER = "1"
$localEnvLines = & $supabaseCli status -o env
if ($LASTEXITCODE -ne 0) { throw "Não foi possível consultar o status do Supabase local." }

$localEnv = @{}
foreach ($line in $localEnvLines) {
  $match = [regex]::Match([string]$line, '^(?<name>[^=]+)=(?<value>.*)$')
  if ($match.Success) {
    $localEnv[$match.Groups["name"].Value] = $match.Groups["value"].Value.Trim().Trim('"')
  }
}

$apiUrl = $localEnv["API_URL"]
if ($apiUrl -ne "http://127.0.0.1:55421") {
  throw "A POC exige a API local http://127.0.0.1:55421; nenhuma outra URL será chamada."
}

$adminKey = $localEnv["SECRET_KEY"]
$publishableKey = $localEnv["PUBLISHABLE_KEY"]
if (-not $adminKey -or -not $publishableKey) {
  throw "A CLI não retornou as chaves necessárias do stack local."
}

Add-Type -AssemblyName System.Net.Http
$http = [System.Net.Http.HttpClient]::new()
$results = [System.Collections.Generic.List[object]]::new()
$testUserId = $null

function Send-LocalRequest($method, $path, $apiKey, $bearerToken, $body, $origin) {
  $request = [System.Net.Http.HttpRequestMessage]::new(
    [System.Net.Http.HttpMethod]::new($method),
    "$script:apiUrl$path"
  )
  $request.Headers.Add("apikey", $apiKey)
  if ($bearerToken) {
    $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new("Bearer", $bearerToken)
  }
  if ($origin) { $request.Headers.Add("Origin", $origin) }
  if ($null -ne $body) {
    $json = ConvertTo-Json -InputObject $body -Depth 8 -Compress
    $request.Content = [System.Net.Http.StringContent]::new($json, [System.Text.Encoding]::UTF8, "application/json")
  }
  $response = $script:http.SendAsync($request).GetAwaiter().GetResult()
  $content = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
  return [pscustomobject]@{ status = [int]$response.StatusCode; content = $content }
}

function Record-Result($name, $passed, $detail) {
  $script:results.Add([pscustomobject]@{ test = $name; result = $(if ($passed) { "PASS" } else { "FAIL" }); detail = $detail })
}

try {
  $fakeEmail = "cpqd-poc-$([guid]::NewGuid().ToString('N').Substring(0, 12))@example.invalid"
  $fakePassword = "Poc-$([guid]::NewGuid().ToString('N'))!aA9"
  $create = Send-LocalRequest "POST" "/auth/v1/admin/users" $adminKey $adminKey @{
    email = $fakeEmail; password = $fakePassword; email_confirm = $true; user_metadata = @{}
  }
  if ($create.status -ne 200) { throw "Auth Admin local recusou a criação da identidade fictícia (HTTP $($create.status))." }
  $testUserId = ($create.content | ConvertFrom-Json).id

  $login = Send-LocalRequest "POST" "/auth/v1/token?grant_type=password" $publishableKey $null @{
    email = $fakeEmail; password = $fakePassword
  }
  if ($login.status -ne 200) { throw "Login local com senha falhou (HTTP $($login.status))." }
  $accessToken = ($login.content | ConvertFrom-Json).access_token
  if (-not $accessToken) { throw "Login local não retornou access token." }
  Record-Result "Auth local cria conta fictícia e login retorna access token" $true "HTTP 200; conta @example.invalid"

  $profileHeaders = @{ key = $adminKey; bearer = $adminKey }
  $profile = @{
    id = $testUserId; email = $fakeEmail; role = "restaurante"; scope_key = "leCafe"; status = "active"
  }
  $insert = Send-LocalRequest "POST" "/rest/v1/poc_profiles" $profileHeaders.key $profileHeaders.bearer $profile $null
  if ($insert.status -ne 201) { throw "Não foi possível provisionar o perfil de teste no schema público (HTTP $($insert.status))." }

  $origin = "http://127.0.0.1:5500"
  $functionPath = "/functions/v1/auth-poc-check"
  $check = { Send-LocalRequest "GET" $functionPath $publishableKey $accessToken $null $origin }.GetNewClosure()

  $valid = & $check
  $validBody = $valid.content | ConvertFrom-Json
  $validPassed = $valid.status -eq 200 -and $validBody.profile.role -eq "restaurante" -and
    $validBody.profile.scope -eq "leCafe" -and $validBody.profile.active -eq $true -and
    $validBody.profile.validScope -eq $true -and $validBody.profile.canManageUsers -eq $false
  Record-Result "Restaurante ativo lê o próprio perfil e não recebe permissão Admin Geral" $validPassed "HTTP $($valid.status); escopo leCafe"

  $null = Send-LocalRequest "DELETE" "/rest/v1/poc_profiles?id=eq.$testUserId" $adminKey $adminKey $null $null
  $withoutProfile = & $check
  $withoutProfileBody = $withoutProfile.content | ConvertFrom-Json
  Record-Result "Usuário autenticado sem perfil é negado" ($withoutProfile.status -eq 403 -and $withoutProfileBody.error -eq "profile_not_found") "HTTP $($withoutProfile.status)"

  $null = Send-LocalRequest "POST" "/rest/v1/poc_profiles" $adminKey $adminKey $profile $null
  $null = Send-LocalRequest "PATCH" "/rest/v1/poc_profiles?id=eq.$testUserId" $adminKey $adminKey @{ status = "blocked" } $null
  $inactive = & $check
  $inactiveBody = $inactive.content | ConvertFrom-Json
  Record-Result "Perfil inativo é negado pela Edge Function" ($inactive.status -eq 403 -and $inactiveBody.error -eq "profile_inactive") "HTTP $($inactive.status)"

  $scopeMismatch = Send-LocalRequest "PATCH" "/rest/v1/poc_profiles?id=eq.$testUserId" $adminKey $adminKey @{ status = "active"; scope_key = "global" } $null
  $readOwnProfile = Send-LocalRequest "GET" "/rest/v1/poc_profiles?id=eq.$testUserId&select=role,scope_key,status" $adminKey $adminKey $null $null
  $currentProfile = ($readOwnProfile.content | ConvertFrom-Json)[0]
  $mismatchDenied = $scopeMismatch.status -eq 400 -and $currentProfile.scope_key -eq "leCafe"
  Record-Result "Papel e escopo incompatíveis são rejeitados pelo constraint do banco" $mismatchDenied "HTTP $($scopeMismatch.status); escopo válido preservado"

  $noToken = Send-LocalRequest "GET" $functionPath $publishableKey $null $null $origin
  Record-Result "Chamada sem token não é autorizada" ($noToken.status -eq 401) "HTTP $($noToken.status)"
}
finally {
  if ($testUserId) {
    $null = Send-LocalRequest "DELETE" "/auth/v1/admin/users/$testUserId" $adminKey $adminKey $null $null
  }
  $http.Dispose()
}

$results | Format-Table -AutoSize | Out-String | Write-Output
if (@($results | Where-Object result -eq "FAIL").Count -gt 0) { exit 1 }
