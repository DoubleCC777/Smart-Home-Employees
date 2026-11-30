import 'package:flutter/material.dart';
import '../api.dart';
import '../widgets/common.dart';

class InboxScreen extends StatelessWidget {
  const InboxScreen();
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('กล่องแจ้งเตือน')),
        body: Loader<List<dynamic>>(
          load: () async {
            final r = await Api.get('/me/inbox', query: {'limit': 50});
            await Api.post('/me/inbox/read');
            return r['items'] as List<dynamic>;
          },
          builder: (context, items, _) {
            if (items.isEmpty) return ListView(children: const [SizedBox(height: 120), Empty('ยังไม่มีการแจ้งเตือน')]);
            return ListView.separated(
              itemCount: items.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (_, i) {
                final x = items[i] as Map;
                final crit = x['severity'] == 'critical';
                return ListTile(
                  leading: Icon(crit ? Icons.warning_amber_rounded : Icons.notifications_none, color: crit ? Colors.redAccent : null),
                  title: Text('${x['title']}', style: TextStyle(fontWeight: x['readAt'] == null ? FontWeight.w700 : FontWeight.w400)),
                  subtitle: Text('${x['body']}\n${fmtTime(x['at'])}'),
                  isThreeLine: true,
                );
              },
            );
          },
        ),
      );
}
