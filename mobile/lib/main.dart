import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'config.dart';
import 'lock.dart';
import 'shell.dart';
import 'theme.dart';

/// แอป Smart Home แบบไฮบริด:
/// หน้าจอทั้งหมดคือเว็บลูกบ้าน (/resident/) เปิดเต็มจอในแอป — เหมือนเว็บทุกหน้าและอัปเดตตามเว็บทันที
/// ส่วนที่เว็บทำเองไม่ได้ แอปทำให้ผ่านสะพาน (bridge.dart): ค้นหา WiFi/บลูทูธ, สแกน QR, ตำแหน่ง,
/// แชร์/บันทึกไฟล์, พิมพ์ใบแจ้งหนี้, ล็อกแอปด้วยลายนิ้วมือ/ใบหน้า
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await AppConfig.load();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    statusBarBrightness: Brightness.dark,
    systemNavigationBarColor: AppColors.bg,
    systemNavigationBarIconBrightness: Brightness.light,
  ));
  runApp(const SmartHomeApp());
}

class SmartHomeApp extends StatelessWidget {
  const SmartHomeApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Smart Home',
        debugShowCheckedModeBanner: false,
        theme: appTheme(),
        home: const AppLockGate(child: WebShell()),
      );
}
