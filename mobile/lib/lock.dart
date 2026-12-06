import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';
import 'config.dart';
import 'theme.dart';

/// ยืนยันตัวตนด้วยลายนิ้วมือ/ใบหน้า (หรือรหัสหน้าจอของมือถือถ้าไม่มี)
class AppLock {
  static final _auth = LocalAuthentication();
  static bool authenticating = false;

  static Future<bool> available() async {
    try {
      return await _auth.isDeviceSupported();
    } catch (_) {
      return false;
    }
  }

  static Future<bool> authenticate(String reason) async {
    authenticating = true;
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        options: const AuthenticationOptions(stickyAuth: true, biometricOnly: false),
      );
    } catch (_) {
      return false;
    } finally {
      authenticating = false;
    }
  }
}

/// ครอบทั้งแอป: ถ้าเปิดล็อกไว้ ถามตอนเปิดแอป และตอนกลับมาหลังพักแอปไว้เกิน 1 นาที
/// หน้าเว็บยังโหลดอยู่ข้างหลัง (ไม่ต้องรอนานหลังปลดล็อก) แต่ถูกบังไว้ทั้งหมด
class AppLockGate extends StatefulWidget {
  final Widget child;
  const AppLockGate({super.key, required this.child});
  @override
  State<AppLockGate> createState() => _AppLockGateState();
}

class _AppLockGateState extends State<AppLockGate> with WidgetsBindingObserver {
  static const relockAfter = Duration(minutes: 1);
  late bool locked = AppConfig.lock;
  DateTime? leftAt;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (locked) WidgetsBinding.instance.addPostFrameCallback((_) => unlock());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (AppLock.authenticating) return; // หน้าต่างสแกนนิ้วทำให้แอปพักชั่วคราว — ไม่นับ
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      leftAt ??= DateTime.now();
    } else if (state == AppLifecycleState.resumed) {
      final away = leftAt == null ? Duration.zero : DateTime.now().difference(leftAt!);
      leftAt = null;
      if (AppConfig.lock && !locked && away > relockAfter) {
        setState(() => locked = true);
        unlock();
      }
    }
  }

  Future<void> unlock() async {
    if (busy) return;
    setState(() => busy = true);
    final ok = await AppLock.authenticate('ปลดล็อก Smart Home');
    if (!mounted) return;
    setState(() {
      busy = false;
      if (ok) locked = false;
    });
  }

  @override
  Widget build(BuildContext context) => Stack(children: [
        widget.child,
        if (locked)
          Positioned.fill(
            child: Material(
              color: AppColors.bg,
              child: SafeArea(
                child: Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    const AppBadge(Icons.lock_outline),
                    const SizedBox(height: 20),
                    const Text('Smart Home ถูกล็อกอยู่', style: TextStyle(color: AppColors.text, fontSize: 20, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 6),
                    const Text('ใช้ลายนิ้วมือ ใบหน้า หรือรหัสหน้าจอเพื่อเข้าใช้งาน', style: TextStyle(color: AppColors.muted)),
                    const SizedBox(height: 24),
                    FilledButton.icon(
                      onPressed: busy ? null : unlock,
                      icon: const Icon(Icons.fingerprint),
                      label: Text(busy ? 'กำลังยืนยัน…' : 'ปลดล็อก'),
                    ),
                  ]),
                ),
              ),
            ),
          ),
      ]);
}
