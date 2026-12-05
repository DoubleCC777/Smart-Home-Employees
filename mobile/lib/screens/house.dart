import 'dart:async';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../api.dart';
import '../widgets/common.dart';
import 'discover.dart';

class HouseScreen extends StatelessWidget {
  final String id, title;
  const HouseScreen({required this.id, required this.title});
  @override
  Widget build(BuildContext context) => DefaultTabController(
        length: 5,
        child: Scaffold(
          appBar: AppBar(
            title: Text(title),
            bottom: const TabBar(tabs: [
              Tab(icon: Icon(Icons.dashboard_outlined), text: 'ภาพรวม'),
              Tab(icon: Icon(Icons.videocam_outlined), text: 'เหตุการณ์'),
              Tab(icon: Icon(Icons.bolt), text: 'ไฟฟ้า'),
              Tab(icon: Icon(Icons.my_location), text: 'Geofence'),
              Tab(icon: Icon(Icons.add_link), text: 'เพิ่มอุปกรณ์'),
            ], isScrollable: true),
          ),
          body: TabBarView(children: [OverviewTab(id), EventsTab(id), EnergyTab(id), GeofenceTab(id), DiscoverTab(id)]),
        ),
      );
}

// ------------------------------------------------------------------ ภาพรวม
class OverviewTab extends StatefulWidget {
  final String id;
  const OverviewTab(this.id);
  @override
  State<OverviewTab> createState() => _OverviewTabState();
}

class _OverviewTabState extends State<OverviewTab> {
  Key key = UniqueKey();
  Future<void> setMode(String m) async {
    try { await Api.put('/houses/${widget.id}/mode', {'mode': m}); setState(() => key = UniqueKey()); } catch (e) { if (mounted) snack(context, '$e', error: true); }
  }

  Future<void> simulate(String type) async {
    try { await Api.post('/houses/${widget.id}/events/simulate', {'type': type}); if (mounted) snack(context, 'สร้างเหตุการณ์ทดสอบแล้ว'); setState(() => key = UniqueKey()); } catch (e) { if (mounted) snack(context, '$e', error: true); }
  }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        key: key,
        load: () async => (await Api.get('/houses/${widget.id}/dashboard')) as Map,
        builder: (context, d, _) {
          final house = d['house'] as Map;
          final dev = d['devices'] as Map;
          final sub = d['subscription'] as Map?;
          final energy = d['energy'] as Map?;
          final today = energy?['today'] as Map?;
          final mode = '${house['security_mode']}';
          final role = '${d['role']}';
          final events = ((d['events'] as Map)['recent'] as List).take(5).toList();
          return ListView(padding: const EdgeInsets.all(16), children: [
            Text('${house['project']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            Text('บ้านเลขที่ ${house['house_no'] ?? ''} · ${house['unit_no']} · มิเตอร์ ${house['meter_no'] ?? '-'}', style: const TextStyle(color: Colors.white60)),
            const SizedBox(height: 14),
            if (role != 'guest') ...[
              const Text('โหมดการแจ้งเตือน', style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              SegmentedButton<String>(
                segments: [for (final e in modeLabel.entries) ButtonSegment(value: e.key, label: Text(e.value, style: const TextStyle(fontSize: 12)))],
                selected: {mode},
                onSelectionChanged: (s) => setMode(s.first),
              ),
              const SizedBox(height: 14),
            ],
            GridView.count(
              crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisSpacing: 10, mainAxisSpacing: 10, childAspectRatio: 1.7,
              children: [
                StatTile(Icons.videocam, 'กล้อง/อุปกรณ์ออนไลน์', '${dev['online']}/${dev['total']}', sub: 'กล้อง ${(dev['cameras'] as List).length} ตัว', color: Colors.greenAccent),
                StatTile(Icons.workspace_premium, 'แพ็กเกจ', '${sub?['package'] ?? '-'}', sub: sub == null ? null : 'หมดอายุ ${fmtTime(sub['expires_at']).split(' ').first}'),
                StatTile(Icons.wb_sunny, 'โซลาร์วันนี้', '${f1(today?['solar'])} kWh', sub: 'ใช้เอง ${today?['selfUsePct'] ?? 0}%', color: Colors.amber),
                StatTile(Icons.electric_bolt, 'ซื้อไฟวันนี้', '${f1(today?['grid'])} kWh', sub: 'ขายคืน ${f1(today?['export'])} kWh', color: Colors.lightBlueAccent),
              ],
            ),
            const SizedBox(height: 16),
            const Text('เหตุการณ์ล่าสุด', style: TextStyle(fontWeight: FontWeight.w700)),
            if (events.isEmpty) const Empty('ยังไม่มีเหตุการณ์'),
            for (final e in events) EventCard(e as Map),
            if (role != 'guest') ...[
              const SizedBox(height: 12),
              const Text('ทดสอบระบบแจ้งเตือน', style: TextStyle(fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final t in const [['person_dwell', 'คนยืนหน้าบ้านนาน'], ['parcel', 'พัสดุมาส่ง'], ['vehicle', 'รถจอด']])
                  OutlinedButton(onPressed: () => simulate(t[0]), child: Text(t[1])),
              ]),
            ],
          ]);
        },
      );
}

class EventCard extends StatelessWidget {
  final Map e;
  const EventCard(this.e);
  @override
  Widget build(BuildContext context) {
    final crit = e['severity'] == 'critical';
    final snap = Api.url(e['snapshotUrl'] as String?);
    return Card(
      margin: const EdgeInsets.only(top: 8),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (snap.isNotEmpty)
          Image.network(snap, height: 180, width: double.infinity, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox(height: 60, child: Center(child: Icon(Icons.broken_image)))),
        ListTile(
          leading: Icon(crit ? Icons.warning_amber_rounded : Icons.circle_notifications_outlined, color: crit ? Colors.redAccent : null),
          title: Text('${e['label']}${e['data'] is Map && (e['data']['seconds'] != null) ? ' · ${((e['data']['seconds'] as num) / 60).toStringAsFixed(1)} นาที' : ''}'),
          subtitle: Text('${e['camera'] ?? ''} · ${fmtTime(e['at'])}'),
        ),
      ]),
    );
  }
}

// ------------------------------------------------------------------ เหตุการณ์
class EventsTab extends StatelessWidget {
  final String id;
  const EventsTab(this.id);
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () async => ((await Api.get('/houses/$id/events', query: {'limit': 40}))['items']) as List<dynamic>,
        builder: (context, items, _) {
          if (items.isEmpty) return ListView(children: const [SizedBox(height: 120), Empty('ยังไม่มีเหตุการณ์')]);
          return ListView.builder(padding: const EdgeInsets.all(16), itemCount: items.length, itemBuilder: (_, i) => EventCard(items[i] as Map));
        },
      );
}

// ------------------------------------------------------------------ ไฟฟ้า
class EnergyTab extends StatelessWidget {
  final String id;
  const EnergyTab(this.id);
  @override
  Widget build(BuildContext context) => Loader<Map>(
        load: () async => (await Api.get('/houses/$id/energy')) as Map,
        builder: (context, d, _) {
          if (d['hasData'] != true) return ListView(children: const [SizedBox(height: 120), Empty('ยังไม่มีข้อมูลไฟฟ้า')]);
          final m = d['month'] as Map;
          final mtd = m['monthToDate'] as Map;
          final normal = m['normal'] as Map;
          final tou = m['tou'] as Map;
          final better = m['better'];
          final hourly = ((d['day'] as Map)['hourly'] as List).cast<Map>();
          final maxLoad = hourly.fold<num>(1, (p, h) => [p, n(h['load']), n(h['solar'])].reduce((a, b) => a > b ? a : b));
          return ListView(padding: const EdgeInsets.all(16), children: [
            Card(
              color: const Color(0xFF3A2416),
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('คาดการณ์ค่าไฟสิ้นเดือน', style: TextStyle(color: Colors.white70)),
                  Text('฿${f0(better == 'tou' ? tou['total'] : normal['total'])}', style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w800)),
                  Text('ประมาณ ${f0(m['projectedUnits'])} หน่วย · ${better == 'tou' ? 'อัตรา TOU ถูกกว่า' : 'อัตราปกติถูกกว่า'} (อีกแบบ ฿${f0(better == 'tou' ? normal['total'] : tou['total'])})', style: const TextStyle(fontSize: 12, color: Colors.white60)),
                ]),
              ),
            ),
            const SizedBox(height: 10),
            GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisSpacing: 10, mainAxisSpacing: 10, childAspectRatio: 1.7, children: [
              StatTile(Icons.home, 'ใช้ไฟเดือนนี้', '${f0(mtd['load'])} kWh'),
              StatTile(Icons.wb_sunny, 'โซลาร์ผลิต', '${f0(mtd['solar'])} kWh', color: Colors.amber),
              StatTile(Icons.savings, 'ประหยัดจากโซลาร์', '฿${f0(m['solarSaving'])}', color: Colors.greenAccent),
              StatTile(Icons.currency_exchange, 'รายได้ขายคืน', '฿${f0(m['exportIncome'])}', color: Colors.lightBlueAccent),
            ]),
            const SizedBox(height: 16),
            const Text('วันนี้รายชั่วโมง (ใช้ไฟ vs โซลาร์)', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            SizedBox(
              height: 130,
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                for (final h in hourly)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 1),
                      child: Stack(alignment: Alignment.bottomCenter, children: [
                        FractionallySizedBox(heightFactor: (n(h['solar']) / maxLoad).clamp(0.01, 1).toDouble(), child: Container(color: Colors.amber.withOpacity(.55))),
                        FractionallySizedBox(heightFactor: (n(h['load']) / maxLoad).clamp(0.01, 1).toDouble(), child: Container(decoration: BoxDecoration(border: Border(top: BorderSide(color: Theme.of(context).colorScheme.primary, width: 3))))),
                      ]),
                    ),
                  ),
              ]),
            ),
            const Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text('00', style: TextStyle(fontSize: 10)), Text('12', style: TextStyle(fontSize: 10)), Text('23', style: TextStyle(fontSize: 10))]),
          ]);
        },
      );
}

// ------------------------------------------------------------------ Geofence
class GeofenceTab extends StatefulWidget {
  final String id;
  const GeofenceTab(this.id);
  @override
  State<GeofenceTab> createState() => _GeofenceTabState();
}

class _GeofenceTabState extends State<GeofenceTab> {
  Key key = UniqueKey();
  StreamSubscription<Position>? sub;
  bool tracking = false;
  String? last;

  Future<bool> ensurePermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) { if (mounted) snack(context, 'กรุณาเปิด GPS ของเครื่อง', error: true); return false; }
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    if (p == LocationPermission.denied || p == LocationPermission.deniedForever) { if (mounted) snack(context, 'ไม่ได้รับอนุญาตใช้ตำแหน่ง', error: true); return false; }
    return true;
  }

  Future<void> report(Position p) async {
    try {
      final r = await Api.post('/houses/${widget.id}/presence', {'lat': p.latitude, 'lng': p.longitude});
      if (mounted) setState(() { last = 'ส่งตำแหน่งล่าสุด ${fmtTime(DateTime.now().toIso8601String())} · ${r is Map ? (r['state'] == 'home' ? 'อยู่บ้าน' : 'อยู่นอกบ้าน') : ''}'; key = UniqueKey(); });
    } catch (e) { if (mounted) snack(context, '$e', error: true); }
  }

  Future<void> once() async {
    if (!await ensurePermission()) return;
    await report(await Geolocator.getCurrentPosition());
  }

  Future<void> toggle(bool on) async {
    if (!on) { await sub?.cancel(); setState(() => tracking = false); return; }
    if (!await ensurePermission()) return;
    sub = Geolocator.getPositionStream(locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, distanceFilter: 50)).listen(report);
    setState(() => tracking = true);
  }

  @override
  void dispose() { sub?.cancel(); super.dispose(); }

  @override
  Widget build(BuildContext context) => Loader<Map>(
        key: key,
        load: () async => (await Api.get('/houses/${widget.id}/geofence')) as Map,
        builder: (context, g, _) {
          final fence = g['geofence'] as Map?;
          final me = g['me'] as Map?;
          final list = (g['presence'] as List).cast<Map>();
          return ListView(padding: const EdgeInsets.all(16), children: [
            if (fence == null) const Empty('บ้านนี้ยังไม่ได้ตั้งพื้นที่ Geofence\nให้เจ้าของบ้านตั้งค่าในหน้าเว็บ')
            else ...[
              Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('รัศมีบ้าน ${fence['radius_m']} เมตร · ${fence['auto_arm'] == true ? 'เปลี่ยนโหมดอัตโนมัติ' : 'ปิดโหมดอัตโนมัติ'}', style: const TextStyle(fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text('โหมดบ้านตอนนี้: ${modeLabel[g['mode']] ?? g['mode']}', style: const TextStyle(color: Colors.white70)),
                if (me != null) Text('คุณ: ${me['state'] == 'home' ? 'อยู่บ้าน' : 'อยู่นอกบ้าน'} (ห่าง ${f0(me['distance_m'])} ม.)', style: const TextStyle(color: Colors.white70)),
              ]))),
              const SizedBox(height: 8),
              SwitchListTile(value: tracking, onChanged: toggle, title: const Text('ส่งตำแหน่งอัตโนมัติ'), subtitle: const Text('ทำงานขณะเปิดแอปอยู่ เมื่อทุกคนออกจากบ้านระบบจะเปลี่ยนเป็นโหมดไม่อยู่บ้าน')),
              FilledButton.tonalIcon(onPressed: once, icon: const Icon(Icons.my_location), label: const Text('ส่งตำแหน่งตอนนี้')),
              if (last != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(last!, style: const TextStyle(fontSize: 12, color: Colors.white60))),
              const SizedBox(height: 16),
              const Text('สมาชิกในบ้าน', style: TextStyle(fontWeight: FontWeight.w700)),
              for (final p in list) ListTile(leading: Icon(p['state'] == 'home' ? Icons.home : Icons.directions_walk, color: p['state'] == 'home' ? Colors.greenAccent : Colors.white54), title: Text('${p['name']}'), subtitle: Text('${p['state'] == 'home' ? 'อยู่บ้าน' : 'อยู่นอกบ้าน'} · ${fmtTime(p['updated_at'])}')),
            ],
          ]);
        },
      );
}
