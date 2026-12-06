import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import 'package:http/http.dart' as http;
import '../config.dart';
import '../widgets/common.dart';

/// ค้นหาอุปกรณ์ในบ้านด้วยมือถือ (ต้องต่อ WiFi เดียวกับบ้าน)
/// - WiFi: หากล่องฮับ (จับคู่ได้ในแตะเดียว — ไม่ต้องพิมพ์รหัส) และอุปกรณ์ Shelly / Tasmota / WLED
/// - บลูทูธ: แสดงอุปกรณ์ใกล้ตัว และบอกว่าต้องเพิ่มผ่านแอปไหน (Smart Life, Mi Home ฯลฯ)
/// เว็บไซต์มองไม่เห็น WiFi/บลูทูธในบ้าน แอปมือถือจึงเป็นตัวช่วยค้นหาและจับคู่
class DiscoverScreen extends StatefulWidget {
  final String houseId, token;
  const DiscoverScreen({super.key, required this.houseId, required this.token});
  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

class LanThing {
  final String ip, kind, name, detail;
  final String? hubCode;
  LanThing(this.ip, this.kind, this.name, this.detail, {this.hubCode});
}

class BleThing {
  final String id, name, hint;
  final int rssi;
  BleThing(this.id, this.name, this.rssi, this.hint);
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  bool wifiBusy = false, bleBusy = false;
  int paired = 0;
  String? pairing;
  int scanned = 0, total = 0;
  final lan = <LanThing>[];
  final ble = <String, BleThing>{};
  String? wifiNote, bleNote;
  StreamSubscription<List<ScanResult>>? _sub;

  @override
  void dispose() {
    _sub?.cancel();
    FlutterBluePlus.stopScan().catchError((_) {});
    super.dispose();
  }

  // ------------------------------------------------------------------ WiFi
  Future<String?> _get(String url, {int ms = 900}) async {
    try {
      final r = await http.get(Uri.parse(url)).timeout(Duration(milliseconds: ms));
      return r.statusCode == 200 ? r.body : null;
    } catch (_) {
      return null;
    }
  }

  Future<LanThing?> _probe(String ip) async {
    final hub = await _get('http://$ip:8780/');
    if (hub != null && hub.contains('กล่องฮับ Smart Home')) {
      final m = RegExp(r'class="code">([A-Z0-9]{3}-[A-Z0-9]{3})<').firstMatch(hub);
      return LanThing(ip, 'hub', 'กล่องฮับ Smart Home', m != null ? 'รอจับคู่ · รหัส ${m.group(1)}' : 'จับคู่กับบ้านแล้ว', hubCode: m?.group(1));
    }
    final shelly = await _get('http://$ip/shelly');
    if (shelly != null && shelly.contains('"mac"')) {
      final name = RegExp(r'"(?:name|app|type)"\s*:\s*"([^"]+)"').firstMatch(shelly)?.group(1) ?? 'Shelly';
      return LanThing(ip, 'shelly', name, 'Shelly');
    }
    final tas = await _get('http://$ip/cm?cmnd=Status%200');
    if (tas != null && tas.contains('"Status"')) {
      final name = RegExp(r'"DeviceName"\s*:\s*"([^"]+)"').firstMatch(tas)?.group(1) ?? 'Tasmota';
      return LanThing(ip, 'tasmota', name, 'Tasmota (เช่น Sonoff)');
    }
    final wled = await _get('http://$ip/json/info');
    if (wled != null && wled.contains('"leds"')) {
      final name = RegExp(r'"name"\s*:\s*"([^"]+)"').firstMatch(wled)?.group(1) ?? 'WLED';
      return LanThing(ip, 'wled', name, 'ไฟเส้น WLED');
    }
    return null;
  }

  Future<void> scanWifi() async {
    setState(() { wifiBusy = true; lan.clear(); scanned = 0; wifiNote = null; });
    try {
      final ifs = await NetworkInterface.list(type: InternetAddressType.IPv4, includeLoopback: false);
      final ips = <String>{};
      for (final i in ifs) {
        for (final a in i.addresses) {
          final p = a.address.split('.');
          if (p.length != 4 || a.address.startsWith('169.254')) continue;
          // ข้ามเครือข่ายมือถือ (4G/5G) — ใช้เฉพาะวงแลนบ้าน
          if (!(p[0] == '192' || p[0] == '10' || (p[0] == '172' && int.parse(p[1]) >= 16 && int.parse(p[1]) <= 31))) continue;
          for (var h = 1; h < 255; h++) {
            final ip = '${p[0]}.${p[1]}.${p[2]}.$h';
            if (ip != a.address) ips.add(ip);
          }
        }
      }
      if (ips.isEmpty) {
        setState(() => wifiNote = 'ไม่พบ WiFi บ้าน — ต่อมือถือเข้ากับ WiFi เดียวกับอุปกรณ์ก่อน');
        return;
      }
      total = ips.length;
      final queue = ips.toList();
      Future<void> worker() async {
        while (queue.isNotEmpty && mounted) {
          final ip = queue.removeLast();
          final t = await _probe(ip);
          if (!mounted) return;
          setState(() { scanned++; if (t != null) lan.add(t); });
        }
      }
      await Future.wait(List.generate(32, (_) => worker()));
      if (lan.isEmpty) wifiNote = 'ไม่พบกล่องฮับหรืออุปกรณ์ที่รองรับใน WiFi นี้';
    } catch (e) {
      wifiNote = 'ค้นหาไม่สำเร็จ: $e';
    } finally {
      if (mounted) setState(() => wifiBusy = false);
    }
  }

  Future<void> pairHub(LanThing h) async {
    setState(() => pairing = h.ip);
    try {
      final uri = Uri.parse('${AppConfig.server}/api/resident/integrations/hub/claim').replace(queryParameters: {'house_id': widget.houseId});
      final r = await http
          .post(uri,
              headers: {'content-type': 'application/json', 'authorization': 'Bearer ${widget.token}'},
              body: jsonEncode({'code': (h.hubCode ?? '').replaceAll('-', ''), 'name': 'กล่องฮับในบ้าน'}))
          .timeout(const Duration(seconds: 30));
      if (r.statusCode >= 400) {
        String msg = 'จับคู่ไม่สำเร็จ (${r.statusCode})';
        try {
          final d = jsonDecode(r.body);
          if (d is Map && (d['error'] ?? d['message']) != null) msg = '${d['error'] ?? d['message']}';
        } catch (_) {}
        throw Exception(msg);
      }
      paired++;
      if (!mounted) return;
      snack(context, 'จับคู่กล่องฮับแล้ว — กล่องจะค้นหาอุปกรณ์ใน WiFi บ้านให้เอง แล้วเลือกนำเข้าได้ในหน้า "เชื่อมต่ออุปกรณ์"');
      scanWifi();
    } catch (e) {
      if (mounted) snack(context, '$e'.replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => pairing = null);
    }
  }

  // ------------------------------------------------------------------ บลูทูธ
  String _hint(ScanResult r) {
    final ids = [...r.advertisementData.serviceUuids.map((g) => g.toString()), ...r.advertisementData.serviceData.keys.map((g) => g.toString())].join(' ').toLowerCase();
    final name = r.advertisementData.advName.toLowerCase();
    if (ids.contains('fd50') || ids.contains('a201') || name.contains('tuya') || name.contains('smart life')) return 'Tuya — เพิ่มในแอป Smart Life แล้วผูกบัญชีในหน้า "เชื่อมต่ออุปกรณ์"';
    if (ids.contains('fe95') || name.startsWith('lywsd') || name.contains('mi ')) return 'Xiaomi — เพิ่มในแอป Mi Home แล้วเชื่อมผ่าน Home Assistant';
    if (ids.contains('fcd2')) return 'BTHome — เชื่อมผ่าน Home Assistant';
    if (ids.contains('fe0f') || name.contains('hue')) return 'Philips Hue — เชื่อมผ่าน Home Assistant';
    if (name.contains('shelly')) return 'Shelly — ตั้ง WiFi ในแอป Shelly แล้วกล่องฮับจะเจอเอง';
    if (name.contains('sonoff') || name.contains('ewelink')) return 'Sonoff — ตั้งค่าในแอป eWeLink';
    return 'ยังไม่รู้จัก — ดูยี่ห้อที่ตัวอุปกรณ์';
  }

  Future<void> scanBle() async {
    setState(() { bleBusy = true; ble.clear(); bleNote = null; });
    try {
      if (!await FlutterBluePlus.isSupported) {
        setState(() { bleNote = 'มือถือนี้ไม่รองรับบลูทูธ'; bleBusy = false; });
        return;
      }
      if (Platform.isAndroid) {
        try { await FlutterBluePlus.turnOn(); } catch (_) {}
      }
      final st = await FlutterBluePlus.adapterState.where((s) => s != BluetoothAdapterState.unknown).first.timeout(const Duration(seconds: 5));
      if (st != BluetoothAdapterState.on) {
        setState(() { bleNote = 'เปิดบลูทูธในมือถือก่อน'; bleBusy = false; });
        return;
      }
      await _sub?.cancel();
      _sub = FlutterBluePlus.scanResults.listen((results) {
        if (!mounted) return;
        setState(() {
          for (final r in results) {
            final name = r.advertisementData.advName.isNotEmpty ? r.advertisementData.advName : r.device.platformName;
            if (name.isEmpty) continue; // ข้ามอุปกรณ์ไม่มีชื่อ (ส่วนใหญ่เป็นมือถือ/หูฟังของคนอื่น)
            ble[r.device.remoteId.toString()] = BleThing(r.device.remoteId.toString(), name, r.rssi, _hint(r));
          }
        });
      });
      await FlutterBluePlus.startScan(timeout: const Duration(seconds: 10));
      await FlutterBluePlus.isScanning.where((s) => s == false).first;
      if (ble.isEmpty) bleNote = 'ไม่พบอุปกรณ์บลูทูธที่มีชื่อใกล้ๆ';
    } catch (e) {
      bleNote = 'สแกนบลูทูธไม่สำเร็จ (อนุญาตสิทธิ์ "อุปกรณ์ใกล้เคียง/ตำแหน่ง" ให้แอปก่อน): $e';
    } finally {
      if (mounted) setState(() => bleBusy = false);
    }
  }

  // ------------------------------------------------------------------ หน้าจอ
  IconData _icon(String k) => switch (k) { 'hub' => Icons.router, 'shelly' => Icons.toggle_on_outlined, 'tasmota' => Icons.power_outlined, 'wled' => Icons.light_outlined, _ => Icons.devices_other };

  @override
  Widget build(BuildContext context) {
    final sortedBle = ble.values.toList()..sort((a, b) => b.rssi.compareTo(a.rssi));
    final hasHub = lan.any((x) => x.kind == 'hub');
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(paired);
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('ค้นหาอุปกรณ์ในบ้าน'),
          leading: IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop(paired)),
        ),
        body: ListView(padding: const EdgeInsets.all(16), children: [
      const Text('ต่อมือถือเข้ากับ WiFi บ้านก่อน แอปจะหากล่องฮับและอุปกรณ์ให้ — จับคู่กล่องได้ในแตะเดียว', style: TextStyle(color: Colors.white60)),
      const SizedBox(height: 14),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.wifi), const SizedBox(width: 8),
              const Expanded(child: Text('WiFi บ้าน', style: TextStyle(fontWeight: FontWeight.w700))),
              FilledButton.icon(onPressed: wifiBusy ? null : scanWifi, icon: const Icon(Icons.search), label: Text(wifiBusy ? 'กำลังค้นหา' : 'ค้นหา')),
            ]),
            if (wifiBusy) Padding(padding: const EdgeInsets.only(top: 10), child: LinearProgressIndicator(value: total == 0 ? null : scanned / total)),
            if (wifiNote != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(wifiNote!, style: const TextStyle(color: Colors.white60))),
            for (final t in lan)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(_icon(t.kind)),
                title: Text(t.name),
                subtitle: Text('${t.detail} · ${t.ip}'),
                trailing: t.hubCode != null
                    ? FilledButton(onPressed: pairing != null ? null : () => pairHub(t), child: Text(pairing == t.ip ? 'กำลังจับคู่' : 'จับคู่'))
                    : null,
              ),
            if (lan.isNotEmpty && !hasHub)
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Text('พบอุปกรณ์แต่ยังไม่มีกล่องฮับ — ต้องมีกล่องฮับในบ้านเพื่อสั่งงานจากนอกบ้าน (ติดต่อนิติบุคคล หรือดูวิธีติดตั้งบน Raspberry Pi)', style: TextStyle(color: Colors.amber, fontSize: 12)),
              ),
          ]),
        ),
      ),
      const SizedBox(height: 12),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.bluetooth), const SizedBox(width: 8),
              const Expanded(child: Text('บลูทูธใกล้ตัว', style: TextStyle(fontWeight: FontWeight.w700))),
              FilledButton.tonalIcon(onPressed: bleBusy ? null : scanBle, icon: const Icon(Icons.bluetooth_searching), label: Text(bleBusy ? 'กำลังสแกน' : 'สแกน')),
            ]),
            if (bleBusy) const Padding(padding: EdgeInsets.only(top: 10), child: LinearProgressIndicator()),
            if (bleNote != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(bleNote!, style: const TextStyle(color: Colors.white60))),
            for (final b in sortedBle.take(30))
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.bluetooth, color: b.rssi > -70 ? Colors.greenAccent : Colors.white54),
                title: Text(b.name),
                subtitle: Text(b.hint),
                trailing: Text('${b.rssi} dBm', style: const TextStyle(fontSize: 11, color: Colors.white54)),
              ),
            const Padding(
              padding: EdgeInsets.only(top: 6),
              child: Text('อุปกรณ์บลูทูธต้องจับคู่ในแอปของยี่ห้อก่อน (สั่งงานได้เฉพาะตอนอยู่ใกล้) — เมื่ออยู่ในแอปนั้นแล้ว เชื่อมเข้าระบบผ่านหน้า "เชื่อมต่ออุปกรณ์" บนเว็บ', style: TextStyle(color: Colors.white54, fontSize: 12)),
            ),
          ]),
        ),
      ),
        ]),
      ),
    );
  }
}
