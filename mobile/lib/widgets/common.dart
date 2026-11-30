import 'package:flutter/material.dart';

void snack(BuildContext c, String msg, {bool error = false}) {
  ScaffoldMessenger.of(c).showSnackBar(SnackBar(content: Text(msg), backgroundColor: error ? Colors.red.shade700 : null));
}

class StatTile extends StatelessWidget {
  final IconData icon;
  final String label, value;
  final String? sub;
  final Color? color;
  const StatTile(this.icon, this.label, this.value, {this.sub, this.color});
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Icon(icon, size: 18, color: color ?? Theme.of(context).colorScheme.primary), const SizedBox(width: 6), Flexible(child: Text(label, style: const TextStyle(fontSize: 12, color: Colors.white70)))]),
            const SizedBox(height: 6),
            FittedBox(fit: BoxFit.scaleDown, child: Text(value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700))),
            if (sub != null) Text(sub!, style: const TextStyle(fontSize: 11, color: Colors.white54)),
          ]),
        ),
      );
}

class Empty extends StatelessWidget {
  final String text;
  const Empty(this.text);
  @override
  Widget build(BuildContext context) => Center(child: Padding(padding: const EdgeInsets.all(32), child: Text(text, style: const TextStyle(color: Colors.white60), textAlign: TextAlign.center)));
}

/// โหลดข้อมูลแล้วแสดงสถานะ กำลังโหลด / ผิดพลาด / ข้อมูล พร้อมดึงรีเฟรช
class Loader<T> extends StatefulWidget {
  final Future<T> Function() load;
  final Widget Function(BuildContext, T, Future<void> Function()) builder;
  const Loader({super.key, required this.load, required this.builder});
  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  T? data;
  Object? error;
  bool loading = true;
  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    try {
      final d = await widget.load();
      if (mounted) setState(() { data = d; error = null; loading = false; });
    } catch (e) {
      if (mounted) setState(() { error = e; loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null && data == null) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text('$error', textAlign: TextAlign.center), const SizedBox(height: 12), FilledButton(onPressed: () { setState(() => loading = true); reload(); }, child: const Text('ลองใหม่'))]));
    }
    return RefreshIndicator(onRefresh: reload, child: widget.builder(context, data as T, reload));
  }
}
