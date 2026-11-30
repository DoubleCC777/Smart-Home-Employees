import 'package:flutter/material.dart';
import 'api.dart';
import 'screens/login.dart';
import 'screens/homes.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.init();
  runApp(const SmartHomeApp());
}

class SmartHomeApp extends StatelessWidget {
  const SmartHomeApp();
  @override
  Widget build(BuildContext context) {
    final scheme = ColorScheme.fromSeed(seedColor: const Color(0xFFFF7A3D), brightness: Brightness.dark);
    return MaterialApp(
      title: 'Smart Home',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorScheme: scheme, useMaterial3: true, scaffoldBackgroundColor: const Color(0xFF16110E)),
      home: Api.token == null ? const LoginScreen() : const HomesScreen(),
    );
  }
}
