import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../theme.dart';

/// เปลี่ยนที่อยู่เซิร์ฟเวอร์ (เช่น ใช้เซิร์ฟเวอร์ของโครงการเอง หรือเครื่องทดสอบในวงแลน)
class ServerScreen extends StatefulWidget {
  const ServerScreen({super.key});
  @override
  State<ServerScreen> createState() => _ServerScreenState();
}

class _ServerScreenState extends State<ServerScreen> {
  late final input = TextEditingController(text: AppConfig.server);
  bool busy = false;
  String? err;

  @override
  void dispose() {
    input.dispose();
    super.dispose();
  }

  Future<void> save() async {
    final url = AppConfig.normalize(input.text);
    setState(() { busy = true; err = null; });
    try {
      final r = await http.get(Uri.parse('$url/resident/')).timeout(const Duration(seconds: 70));
      if (r.statusCode >= 400) throw Exception('HTTP ${r.statusCode}');
      await AppConfig.setServer(url);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() { busy = false; err = 'เปิด $url/resident/ ไม่ได้ — ตรวจที่อยู่และอินเทอร์เน็ต'; });
    }
  }

  Future<void> reset() async {
    await AppConfig.resetServer();
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('เซิร์ฟเวอร์')),
        body: ListView(padding: const EdgeInsets.all(20), children: [
          const Text('ที่อยู่เว็บของระบบ Smart Home', style: TextStyle(color: AppColors.text, fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          const Text('ปกติไม่ต้องเปลี่ยน — ใช้เมื่อโครงการมีเซิร์ฟเวอร์ของตัวเอง หรือทดสอบกับเครื่องในวงแลน (เช่น http://192.168.1.20:3000)', style: TextStyle(color: AppColors.muted, fontSize: 13)),
          const SizedBox(height: 16),
          TextField(
            controller: input,
            keyboardType: TextInputType.url,
            autocorrect: false,
            decoration: InputDecoration(labelText: 'ที่อยู่เซิร์ฟเวอร์', errorText: err, errorMaxLines: 3),
            onSubmitted: (_) => busy ? null : save(),
          ),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : save, child: Text(busy ? 'กำลังตรวจ… (อาจถึง 1 นาที)' : 'บันทึก')),
          const SizedBox(height: 8),
          TextButton(onPressed: busy ? null : reset, child: const Text('ใช้ค่าเริ่มต้น')),
          const SizedBox(height: 4),
          const Text(AppConfig.defaultServer, textAlign: TextAlign.center, style: TextStyle(color: AppColors.muted, fontSize: 12)),
        ]),
      );
}
