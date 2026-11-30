import 'package:flutter/material.dart';
import '../api.dart';
import '../widgets/common.dart';
import 'house.dart';
import 'inbox.dart';
import 'login.dart';
import 'scan.dart';

class HomesScreen extends StatefulWidget {
  const HomesScreen();
  @override
  State<HomesScreen> createState() => _HomesScreenState();
}

class _HomesScreenState extends State<HomesScreen> {
  int unread = 0;
  Key key = UniqueKey();

  @override
  void initState() {
    super.initState();
    loadUnread();
  }

  Future<void> loadUnread() async {
    try {
      final r = await Api.get('/me/inbox/unread');
      if (mounted) setState(() => unread = (r['unread'] as num).toInt());
    } catch (_) {}
  }

  Future<void> scan() async {
    final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const ScanScreen()));
    if (ok == true && mounted) setState(() => key = UniqueKey());
  }

  Future<void> logout() async {
    await Api.logout();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text('สวัสดี ${Api.user?['name'] ?? ''}'),
          actions: [
            IconButton(
              icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.notifications_outlined)),
              onPressed: () async { await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const InboxScreen())); loadUnread(); },
            ),
            IconButton(icon: const Icon(Icons.logout), onPressed: logout),
          ],
        ),
        floatingActionButton: FloatingActionButton.extended(onPressed: scan, icon: const Icon(Icons.qr_code_scanner), label: const Text('สแกน QR เข้าบ้าน')),
        body: Loader<List<dynamic>>(
          key: key,
          load: () async => (await Api.get('/me/houses')) as List<dynamic>,
          builder: (context, houses, reload) {
            if (houses.isEmpty) return ListView(children: const [SizedBox(height: 120), Empty('ยังไม่มีบ้านในบัญชีนี้\nสแกน QR ที่เจ้าของบ้านสร้างให้เพื่อเข้าบ้าน')]);
            return ListView.builder(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
              itemCount: houses.length,
              itemBuilder: (_, i) {
                final h = houses[i] as Map;
                final pending = h['status'] == 'pending';
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ListTile(
                    contentPadding: const EdgeInsets.all(16),
                    leading: CircleAvatar(radius: 26, child: Text('${h['unit_no']}'.split('-').first)),
                    title: Text('บ้านเลขที่ ${h['house_no'] ?? h['unit_no']}  (${h['unit_no']})', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                        Text('${h['project']}', style: const TextStyle(color: Colors.white70)),
                        Chip(label: Text(roleLabel[h['role']] ?? '${h['role']}'), visualDensity: VisualDensity.compact),
                        if (pending) const Chip(label: Text('รออนุมัติ'), visualDensity: VisualDensity.compact)
                        else Chip(label: Text(modeLabel[h['security_mode']] ?? '${h['security_mode']}'), visualDensity: VisualDensity.compact),
                        Text('กล้อง ${h['cameras']} · สมาชิก ${h['members']}', style: const TextStyle(fontSize: 12, color: Colors.white54)),
                      ]),
                    ),
                    trailing: pending ? null : const Icon(Icons.chevron_right),
                    onTap: pending ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => HouseScreen(id: '${h['id']}', title: 'บ้าน ${h['unit_no']}'))),
                  ),
                );
              },
            );
          },
        ),
      );
}
