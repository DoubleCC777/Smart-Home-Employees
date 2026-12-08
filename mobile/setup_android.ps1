# รันในโฟลเดอร์ mobile:  powershell -ExecutionPolicy Bypass -File .\setup_android.ps1
# สร้างโครง Android ของ Flutter แล้วเติมสิทธิ์/ค่าที่แอปต้องใช้ — รันซ้ำได้ (ไม่เติมซ้ำ)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
flutter create . --platforms=android --project-name smarthome_app --org com.smarthome
# ลบไฟล์ทดสอบตัวอย่างของ flutter create (อ้างถึงหน้าจอที่ไม่มีในแอปนี้)
if (Test-Path 'test\widget_test.dart') { Remove-Item 'test\widget_test.dart' }

$m = 'android\app\src\main\AndroidManifest.xml'
$x = Get-Content $m -Raw -Encoding UTF8

# 1) สิทธิ์: อินเทอร์เน็ต กล้อง (สแกน QR) ตำแหน่ง (แผนที่/เข้าออกบ้าน) บลูทูธ+WiFi (ค้นหาอุปกรณ์) ลายนิ้วมือ
$perms = @(
  'android.permission.INTERNET',
  'android.permission.CAMERA',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_WIFI_STATE',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.USE_BIOMETRIC'
)
$add = ''
foreach ($p in $perms) { if ($x -notmatch [regex]::Escape($p)) { $add += "    <uses-permission android:name=`"$p`"/>`n" } }
if ($x -notmatch 'android.permission.BLUETOOTH_SCAN') {
  $add += @"
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30"/>
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30"/>

"@
}
if ($add) { $x = $x -replace '(<manifest[^>]*>)', "`$1`n$add" }

# 2) อนุญาต http (เซิร์ฟเวอร์ทดสอบในวงแลน) · ชื่อแอป
if ($x -notmatch 'usesCleartextTraffic') { $x = $x -replace '<application', '<application android:usesCleartextTraffic="true"' }
$x = $x -replace 'android:label="smarthome_app"', 'android:label="Smart Home"'

# 3) เปิดลิงก์ภายนอกด้วยแอปของมือถือ (LINE, โทร, อีเมล, เว็บ)
if ($x -notmatch 'android:scheme="line"') {
  $q = @"
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="https"/></intent>
        <intent><action android:name="android.intent.action.VIEW"/><data android:scheme="line"/></intent>
        <intent><action android:name="android.intent.action.DIAL"/><data android:scheme="tel"/></intent>
        <intent><action android:name="android.intent.action.SENDTO"/><data android:scheme="mailto"/></intent>
"@
  if ($x -match '<queries>') { $x = $x -replace '<queries>', "<queries>`n$q" }
  else { $x = $x -replace '</manifest>', "    <queries>`n$q    </queries>`n</manifest>" }
}
Set-Content $m $x -Encoding UTF8

# 4) ลายนิ้วมือ/ใบหน้า (local_auth) ต้องใช้ FlutterFragmentActivity
$act = Get-ChildItem 'android\app\src\main' -Recurse -Include 'MainActivity.kt','MainActivity.java' | Select-Object -First 1
if ($act) {
  $a = Get-Content $act.FullName -Raw -Encoding UTF8
  if ($a -notmatch 'FlutterFragmentActivity') {
    $a = $a -replace 'io\.flutter\.embedding\.android\.FlutterActivity', 'io.flutter.embedding.android.FlutterFragmentActivity'
    $a = $a -replace '\bFlutterActivity\b', 'FlutterFragmentActivity'
    Set-Content $act.FullName $a -Encoding UTF8
  }
}

flutter pub get
# 5) ไอคอนแอป (บ้านสีส้ม)
dart run flutter_launcher_icons
Write-Host "เสร็จแล้ว เปิดโฟลเดอร์นี้ด้วย Android Studio แล้วกด Run (หรือพิมพ์ flutter run)" -ForegroundColor Green
