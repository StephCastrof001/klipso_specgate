# klipso_specgate installer
# Extracts the ```js code block from each hooks/docs/*.md into hooks/src/*.js
# Then runs verification (block + allow paths) on each extracted hook.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$docsDir = Join-Path $root "hooks\docs"
$srcDir = Join-Path $root "hooks\src"

New-Item -ItemType Directory -Force $srcDir | Out-Null

Write-Host ""
Write-Host "=== klipso_specgate: extracting hooks ===" -ForegroundColor Cyan

$extracted = 0
Get-ChildItem (Join-Path $docsDir "*.md") | ForEach-Object {
    $name = $_.BaseName
    $content = Get-Content $_.FullName -Raw

    if ($content -match '(?s)```js\r?\n(.*?)\r?\n```') {
        $code = $Matches[1]
        $outFile = Join-Path $srcDir ($name + ".js")
        [System.IO.File]::WriteAllText($outFile, $code, (New-Object System.Text.UTF8Encoding $false))
        Write-Host ("  [OK] " + $name + ".js") -ForegroundColor Green
        $extracted++
    } else {
        Write-Host ("  [SKIP] " + $name + " - no js block found") -ForegroundColor Yellow
    }
}

Write-Host ("Extracted: " + $extracted + " hooks") -ForegroundColor Cyan

# --- Verification ---
Write-Host ""
Write-Host "=== Verification ===" -ForegroundColor Cyan

function Test-Hook {
    param($HookName, $InputJson, $ExpectBlock, $Label)
    $hookPath = Join-Path $srcDir ($HookName + ".js")
    if (-not (Test-Path $hookPath)) {
        Write-Host ("  [MISS] " + $HookName + " not extracted") -ForegroundColor Red
        return $false
    }

    $tmpFile = [System.IO.Path]::GetTempFileName()
    [System.IO.File]::WriteAllText($tmpFile, $InputJson, (New-Object System.Text.UTF8Encoding $false))

    cmd /c ("node """ + $hookPath + """ < """ + $tmpFile + """ > nul 2>&1")
    $blocked = ($LASTEXITCODE -eq 2)
    Remove-Item $tmpFile -Force

    if ($blocked -eq $ExpectBlock) {
        Write-Host ("  [PASS] " + $Label) -ForegroundColor Green
        return $true
    } else {
        Write-Host ("  [FAIL] " + $Label + " (expected block=" + $ExpectBlock + ", got block=" + $blocked + ")") -ForegroundColor Red
        return $false
    }
}

$jsonSleep = @'
{"tool_name":"Bash","tool_input":{"command":"sleep 120"}}
'@
$jsonGitStatus = @'
{"tool_name":"Bash","tool_input":{"command":"git status"}}
'@
$jsonNoVerify = @'
{"tool_name":"Bash","tool_input":{"command":"git commit --no-verify -m x"}}
'@
$jsonTddWrite = @'
{"tool_name":"Write","tool_input":{"file_path":"C:/tmp_specgate_test/src/auth.ts","content":"x"}}
'@
$jsonTddRead = @'
{"tool_name":"Read","tool_input":{"file_path":"C:/tmp_specgate_test/src/auth.ts"}}
'@
$jsonConfNo = @'
{"tool_name":"Write","tool_input":{"file_path":"C:/x/src/auth.ts","content":"export function f() {}"}}
'@
$jsonConfYes = @'
{"tool_name":"Write","tool_input":{"file_path":"C:/x/src/auth.ts","content":"// @confidence: 85\nexport function f() {}"}}
'@
$jsonSpecGate = @'
{"tool_name":"Write","tool_input":{"file_path":"C:/tmp_specgate_test/src/auth.ts","content":"x"}}
'@

$results = @()
$results += Test-Hook "rule-enforcer" $jsonSleep $true "rule-enforcer blocks sleep"
$results += Test-Hook "rule-enforcer" $jsonGitStatus $false "rule-enforcer allows git status"
$results += Test-Hook "rule-enforcer" $jsonNoVerify $true "rule-enforcer blocks --no-verify"
$results += Test-Hook "tdd-enforcer" $jsonTddWrite $true "tdd-enforcer blocks src write without test"
$results += Test-Hook "tdd-enforcer" $jsonTddRead $false "tdd-enforcer ignores Read"
$results += Test-Hook "confidence-gate" $jsonConfNo $true "confidence-gate blocks missing annotation"
$results += Test-Hook "confidence-gate" $jsonConfYes $false "confidence-gate allows annotated file"
$results += Test-Hook "spec-gate" $jsonSpecGate $true "spec-gate blocks without docs/spec.md"

$pass = ($results | Where-Object { $_ -eq $true }).Count
$total = $results.Count

Write-Host ""
if ($pass -eq $total) {
    Write-Host ("=== Result: " + $pass + "/" + $total + " checks passed ===") -ForegroundColor Green
    Write-Host "Next step: merge settings-fragment.json into ~/.claude/settings.json" -ForegroundColor Cyan
    exit 0
} else {
    Write-Host ("=== Result: " + $pass + "/" + $total + " checks passed ===") -ForegroundColor Red
    exit 1
}
