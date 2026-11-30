import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../api.dart';
import '../widgets/common.dart';

/// สแกน QR เชิญเข้าบ้าน (รูปแบบ smarthome://join?t=โทเคน หรือลิงก์ที่มี ?t=)
class ScanScreen extends StatefulWidget {
  const ScanScreen();
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  final controller = MobileScannerController(formats: [BarcodeFormat.qrCode]);
  final manual = TextEditingController();
  bool busy = false;

  String? tokenOf(String raw) {
    final m = RegExp(r'[?&]t=([^&\s]+)').firstMatch(raw);
    if (m != null) return Uri.decodeComponent(m.group(1)!);
    final t = raw.trim();
    return t.length > 16 && !t.contains(' ') ? t : null;
  }

  Future<void> redeem(String raw) async {
    if (busy) return;
    final t = tokenOf(raw);
    if (t == null) { snack(context, 'QR นี้ไม่ใช่รหัสเชิญเข้าบ้าน', error: true); return; }
    setState(() => busy = true);
    try {
      final r = await Api.post('/invitations/redeem', {'token': t});
      if (!mounted) return;
      snack(context, r['status'] == 'active' ? 'เข้าบ้านสำเร็จ' : 'ส่งคำขอแล้ว รอเจ้าของบ้านอนุมัติ');
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) { snack(context, '$e', error: true); setState(() => busy = false); }
    }
  }

  @override
  void dispose() { controller.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('สแกน QR เข้าบ้าน')),
        body: Column(children: [
          Expanded(
            child: MobileScanner(
              controller: controller,
              onDetect: (cap) { final v = cap.barcodes.firstOrNull?.rawValue; if (v != null) redeem(v); },
              errorBuilder: (c, e, _) => const Empty('เปิดกล้องไม่ได้ อนุญาตการใช้กล้อง หรือวางรหัสเชิญด้านล่าง'),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Expanded(child: TextField(controller: manual, decoration: const InputDecoration(labelText: 'หรือวางลิงก์/รหัสเชิญ', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              FilledButton(onPressed: busy ? null : () => redeem(manual.text), child: const Text('ตกลง')),
            ]),
          ),
        ]),
      );
}
