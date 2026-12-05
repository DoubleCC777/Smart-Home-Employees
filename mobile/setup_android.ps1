# รันครั้งเดียวในโฟลเดอร์ mobile:  powershell -ExecutionPolicy Bypass -File .\setup_android.ps1
# สร้างโครง Android ของ Flutter แล้วเติมสิทธิ์ที่แอปต้องใช้ (อินเทอร์เน็ต กล้อง ตำแหน่ง)
$ErrorActionPreference = 'Stop'
flutter create . --platforms=android --project-name smarthome_app --org com.smarthome
$m = 'android\app\src\main\AndroidManifest.xml'
$x = Get-Content $m -Raw -Encoding UTF8
if ($x -notmatch 'android.permission.INTERNET') {
  $perm = @"
    <uses-permission android:name="android.permission.INTERNET"/>
    <uses-permission android:name="android.permission.CAMERA"/>
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>
"@
  $x = $x -replace '(<manifest[^>]*>)', "`$1`n$perm"
  # อนุญาต http (เซิร์ฟเวอร์ในเครื่อง/วงแลน) สำหรับช่วงพัฒนา
  $x = $x -replace '<application', '<application android:usesCleartextTraffic="true"'
  Set-Content $m $x -Encoding UTF8
}
# บลูทูธ (หน้า "เพิ่มอุปกรณ์" สแกนอุปกรณ์ใกล้ตัว) · Android 12+ ใช้ BLUETOOTH_SCAN/CONNECT · รุ่นเก่าใช้ BLUETOOTH + ตำแหน่ง
$x = Get-Content $m -Raw -Encoding UTF8
if ($x -notmatch 'android.permission.BLUETOOTH_SCAN') {
  $bt = @"
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30"/>
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30"/>
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE"/>
"@
  $x = $x -replace '(<manifest[^>]*>)', "`$1`n$bt"
  Set-Content $m $x -Encoding UTF8
}
flutter pub get
Write-Host "เสร็จแล้ว เปิดโฟลเดอร์ mobile ด้วย Android Studio แล้วกด Run" -ForegroundColor Green
