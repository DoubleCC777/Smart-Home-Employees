import 'package:flutter/material.dart';
import '../api.dart';
import '../widgets/common.dart';
import 'homes.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen();
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final server = TextEditingController(text: Api.base);
  final email = TextEditingController();
  final pass = TextEditingController();
  bool busy = false;

  Future<void> submit() async {
    setState(() => busy = true);
    try {
      await Api.setBase(server.text);
      await Api.login(email.text, pass.text);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const HomesScreen()));
    } catch (e) {
      if (mounted) snack(context, '$e', error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Icon(Icons.home_work_rounded, size: 64, color: Theme.of(context).colorScheme.primary),
                  const SizedBox(height: 8),
                  const Text('Smart Home', textAlign: TextAlign.center, style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800)),
                  const Text('กล้อง · ไฟฟ้า · บ้าน', textAlign: TextAlign.center, style: TextStyle(color: Colors.white60)),
                  const SizedBox(height: 28),
                  TextField(controller: server, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'ที่อยู่เซิร์ฟเวอร์', helperText: 'Emulator: http://10.0.2.2:3000 · มือถือจริง: http://IP-คอม:3000', border: OutlineInputBorder())),
                  const SizedBox(height: 14),
                  TextField(controller: email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'อีเมล', border: OutlineInputBorder())),
                  const SizedBox(height: 14),
                  TextField(controller: pass, obscureText: true, onSubmitted: (_) => submit(), decoration: const InputDecoration(labelText: 'รหัสผ่าน', border: OutlineInputBorder())),
                  const SizedBox(height: 18),
                  FilledButton(onPressed: busy ? null : submit, child: Padding(padding: const EdgeInsets.all(12), child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('เข้าสู่ระบบ'))),
                  TextButton(onPressed: () { email.text = 'owner@demo.local'; pass.text = 'demo1234'; }, child: const Text('ใช้บัญชีเดโม (เจ้าของบ้าน)')),
                ]),
              ),
            ),
          ),
        ),
      );
}
