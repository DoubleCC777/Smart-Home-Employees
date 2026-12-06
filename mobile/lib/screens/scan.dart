import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// สแกน QR ด้วยกล้อง แล้วส่งข้อความใน QR กลับให้หน้าเว็บ (เช่น คำเชิญ, รหัสกล่องฮับ)
class ScanScreen extends StatefulWidget {
  final String title;
  const ScanScreen({super.key, this.title = 'สแกน QR'});
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  final controller = MobileScannerController(formats: [BarcodeFormat.qrCode]);
  final manual = TextEditingController();
  bool done = false;

  void finish(String? v) {
    final t = v?.trim() ?? '';
    if (done || t.isEmpty) return;
    done = true;
    Navigator.of(context).pop(t);
  }

  @override
  void dispose() {
    controller.dispose();
    manual.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: Column(children: [
          Expanded(
            child: Stack(fit: StackFit.expand, children: [
              MobileScanner(
                controller: controller,
                onDetect: (cap) => finish(cap.barcodes.isEmpty ? null : cap.barcodes.first.rawValue),
                errorBuilder: (c, e, _) => const Empty('เปิดกล้องไม่ได้ — อนุญาตให้แอปใช้กล้อง หรือพิมพ์ข้อความด้านล่าง'),
              ),
              IgnorePointer(
                child: Center(
                  child: Container(
                    width: 240,
                    height: 240,
                    decoration: BoxDecoration(border: Border.all(color: AppColors.brand, width: 3), borderRadius: BorderRadius.circular(28)),
                  ),
                ),
              ),
            ]),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(children: [
                Expanded(child: TextField(controller: manual, decoration: const InputDecoration(labelText: 'หรือพิมพ์/วางข้อความ'))),
                const SizedBox(width: 8),
                FilledButton(onPressed: () => finish(manual.text), child: const Text('ตกลง')),
              ]),
            ),
          ),
        ]),
      );
}
