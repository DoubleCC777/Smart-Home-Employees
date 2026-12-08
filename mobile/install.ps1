# ติดตั้งแอป Smart Home (Flutter) อัตโนมัติ: Flutter SDK -> PATH -> สัญญา Android -> คัดลอกโปรเจกต์ -> สร้างโครง Android -> เปิด Android Studio
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$src = $PSScriptRoot
$dest = Join-Path $env:USERPROFILE 'AndroidStudioProjects\smarthome_app'
$flutterHome = 'C:\flutter'
function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }

# 1) Flutter SDK
if (-not (Get-Command flutter -ErrorAction SilentlyContinue)) {
  if (-not (Test-Path "$flutterHome\bin\flutter.bat")) {
    Step 'ดาวน์โหลด Flutter SDK (ประมาณ 1 GB ใช้เวลาสักครู่)'
    $rel = Invoke-RestMethod 'https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json'
    $stable = $rel.releases | Where-Object { $_.hash -eq $rel.current_release.stable } | Select-Object -First 1
    $zip = Join-Path $env:TEMP 'flutter_sdk.zip'
    Write-Host "Flutter $($stable.version)"
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest "$($rel.base_url)/$($stable.archive)" -OutFile $zip
    Step 'แตกไฟล์ Flutter ไปที่ C:\'
    Expand-Archive $zip -DestinationPath 'C:\' -Force
    Remove-Item $zip
  }
  Step 'เพิ่ม Flutter เข้า PATH'
  $p = [Environment]::GetEnvironmentVariable('Path', 'User')
  if ($p -notlike "*$flutterHome\bin*") { [Environment]::SetEnvironmentVariable('Path', "$p;$flutterHome\bin", 'User') }
  $env:Path += ";$flutterHome\bin"
}
flutter config --no-analytics | Out-Null

# 2) สัญญาอนุญาต Android SDK
Step 'ยอมรับสัญญาอนุญาต Android SDK'
("y`n" * 20) | flutter doctor --android-licenses

# 3) คัดลอกโปรเจกต์
Step "คัดลอกโปรเจกต์ไปที่ $dest"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
# ลบโค้ดแอปรุ่นเก่า (ไฟล์ที่ถูกลบในรุ่นใหม่จะไม่ค้าง) — โครง android ที่สร้างไว้ยังอยู่
foreach ($old in @('lib', 'pubspec.lock', 'test\widget_test.dart')) { $t = Join-Path $dest $old; if (Test-Path $t) { Remove-Item $t -Recurse -Force } }
Copy-Item -Path (Join-Path $src '*') -Destination $dest -Recurse -Force -Exclude 'install.ps1', 'ติดตั้ง.bat'
Set-Location $dest

# 4) สร้างโครง Android + สิทธิ์
Step 'สร้างโครง Android'
& (Join-Path $dest 'setup_android.ps1')

# 5) เปิด Android Studio
$studio = @("$env:ProgramFiles\Android\Android Studio\bin\studio64.exe", "$env:LOCALAPPDATA\Programs\Android Studio\bin\studio64.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
Write-Host "`nติดตั้งเสร็จแล้ว: $dest" -ForegroundColor Green
flutter doctor
if ($studio) { Start-Process $studio -ArgumentList "`"$dest`""; Write-Host 'กำลังเปิด Android Studio: เลือก Emulator แล้วกดปุ่ม Run' -ForegroundColor Green }
else { Write-Host 'เปิด Android Studio แล้ว File > Open เลือกโฟลเดอร์ข้างบน แล้วกด Run' -ForegroundColor Yellow }
