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
flutter pub get
Write-Host "เสร็จแล้ว เปิดโฟลเดอร์ mobile ด้วย Android Studio แล้วกด Run" -ForegroundColor Green
