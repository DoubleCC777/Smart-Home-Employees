import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'bridge.dart';
import 'config.dart';
import 'screens/server.dart';
import 'theme.dart';
import 'widgets/common.dart';

/// เปิดเว็บลูกบ้านเต็มจอ + หน้ารอโหลด (Render แพ็กเกจฟรีตื่นช้า) + หน้าออฟไลน์ + ปุ่มย้อนกลับของมือถือ
class WebShell extends StatefulWidget {
  const WebShell({super.key});
  @override
  State<WebShell> createState() => WebShellState();
}

class WebShellState extends State<WebShell> {
  late final WebViewController controller;
  late final NativeBridge bridge;
  int progress = 0;
  bool loadedOnce = false;
  bool slow = false;
  bool light = false;
  String? error;
  Timer? _slowTimer;
  DateTime? _lastBack;

  @override
  void initState() {
    super.initState();
    bridge = NativeBridge(this);
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(AppColors.bg)
      ..addJavaScriptChannel('SmartHomeNative', onMessageReceived: (m) => bridge.handle(m.message))
      ..setNavigationDelegate(NavigationDelegate(
        onProgress: (p) {
          if (mounted) setState(() => progress = p);
        },
        onPageStarted: (_) {
          if (mounted && error != null) setState(() => error = null);
        },
        onPageFinished: (_) {
          _slowTimer?.cancel();
          if (mounted) setState(() { loadedOnce = true; slow = false; });
        },
        onWebResourceError: (e) {
          if (e.isForMainFrame == false) return;
          _slowTimer?.cancel();
          if (mounted) setState(() => error = _errorText(e));
        },
        onNavigationRequest: (r) {
          final url = r.url;
          if (AppConfig.sameOrigin(url) || url.startsWith('about:') || url.startsWith('data:') || url.startsWith('blob:')) {
            return NavigationDecision.navigate;
          }
          // ลิงก์ภายนอก (LINE, โทร, อีเมล, เว็บอื่น) เปิดด้วยแอปของมือถือ
          final u = Uri.tryParse(url);
          if (u != null) launchUrl(u, mode: LaunchMode.externalApplication).catchError((_) => false);
          return NavigationDecision.prevent;
        },
      ));
    _start();
  }

  @override
  void dispose() {
    _slowTimer?.cancel();
    super.dispose();
  }

  Future<void> _start() async {
    try {
      final ua = await controller.getUserAgent();
      if (ua != null && !ua.contains('SmartHomeApp')) await controller.setUserAgent('$ua SmartHomeApp/${AppConfig.version}');
    } catch (_) {/* ใช้ค่าเดิม */}
    final p = controller.platform;
    if (p is AndroidWebViewController) {
      await AndroidWebViewController.enableDebugging(kDebugMode);
      await p.setMediaPlaybackRequiresUserGesture(false); // วิดีโอกล้องเล่นเองได้
    }
    if (mounted) load();
  }

  String _errorText(WebResourceError e) {
    final d = e.description.toLowerCase();
    if (d.contains('internet') || d.contains('name_not_resolved') || d.contains('host') || d.contains('offline') || d.contains('network')) {
      return 'ไม่มีอินเทอร์เน็ต หรือหาเซิร์ฟเวอร์ไม่เจอ';
    }
    if (d.contains('timed_out') || d.contains('timeout')) return 'เซิร์ฟเวอร์ตอบช้าเกินไป';
    return 'เปิดหน้าเว็บไม่สำเร็จ (${e.description})';
  }

  void load() {
    setState(() { error = null; slow = false; progress = 0; });
    _slowTimer?.cancel();
    _slowTimer = Timer(const Duration(seconds: 8), () {
      if (mounted && !loadedOnce) setState(() => slow = true);
    });
    controller.loadRequest(Uri.parse(AppConfig.residentUrl));
  }

  /// ตอบกลับหน้าเว็บ (window.__nativeResolve)
  Future<void> reply(String id, bool ok, Object? data) async {
    final js = 'window.__nativeResolve && window.__nativeResolve(${jsonEncode(id)}, $ok, ${jsonEncode(data)});';
    try {
      await controller.runJavaScript(js);
    } catch (_) {/* หน้าเปลี่ยนไปแล้ว */}
  }

  Future<bool> currentPageIsOurs() async {
    final url = await controller.currentUrl();
    return url != null && AppConfig.sameOrigin(url);
  }

  /// เปลี่ยนสีแถบสถานะตามธีมของเว็บ
  void setLight(bool v) {
    if (!mounted) return;
    setState(() => light = v);
    SystemChrome.setSystemUIOverlayStyle(SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: v ? Brightness.dark : Brightness.light,
      statusBarBrightness: v ? Brightness.light : Brightness.dark,
      systemNavigationBarColor: v ? AppColors.bgLight : AppColors.bg,
      systemNavigationBarIconBrightness: v ? Brightness.dark : Brightness.light,
    ));
  }

  Future<bool> changeServer() async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const ServerScreen()));
    if (changed == true && mounted) {
      setState(() => loadedOnce = false);
      await controller.clearCache();
      load();
      return true;
    }
    return false;
  }

  Future<void> _onBack() async {
    if (await controller.canGoBack()) {
      await controller.goBack();
      return;
    }
    final now = DateTime.now();
    if (_lastBack != null && now.difference(_lastBack!) < const Duration(seconds: 2)) {
      await SystemNavigator.pop();
      return;
    }
    _lastBack = now;
    if (mounted) snack(context, 'กดย้อนกลับอีกครั้งเพื่อออกจากแอป');
  }

  @override
  Widget build(BuildContext context) {
    final bg = light ? AppColors.bgLight : AppColors.bg;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBack();
      },
      child: Scaffold(
        backgroundColor: bg,
        body: SafeArea(
          child: Stack(children: [
            Positioned.fill(child: WebViewWidget(controller: controller)),
            if (loadedOnce && progress < 100 && error == null)
              Positioned(top: 0, left: 0, right: 0, child: LinearProgressIndicator(value: progress / 100, minHeight: 2, backgroundColor: Colors.transparent)),
            if (!loadedOnce && error == null) Positioned.fill(child: _Splash(slow: slow, progress: progress)),
            if (error != null)
              Positioned.fill(child: _Offline(message: error!, onRetry: load, onServer: changeServer)),
          ]),
        ),
      ),
    );
  }
}

class _Splash extends StatelessWidget {
  final bool slow;
  final int progress;
  const _Splash({required this.slow, required this.progress});
  @override
  Widget build(BuildContext context) => Container(
        color: AppColors.bg,
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          const AppBadge(Icons.home_rounded, size: 84),
          const SizedBox(height: 22),
          const Text('Smart Home', style: TextStyle(color: AppColors.text, fontSize: 26, fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          const Text('บ้านอัจฉริยะ 3 in 1 · กล้อง · พลังงาน · จัดการบ้าน', style: TextStyle(color: AppColors.muted), textAlign: TextAlign.center),
          const SizedBox(height: 32),
          SizedBox(
            width: 180,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(value: progress > 5 ? progress / 100 : null, minHeight: 5, backgroundColor: const Color(0x22FFFFFF)),
            ),
          ),
          const SizedBox(height: 16),
          AnimatedOpacity(
            opacity: slow ? 1 : 0,
            duration: const Duration(milliseconds: 400),
            child: const Text('กำลังปลุกเซิร์ฟเวอร์ — ครั้งแรกของวันอาจใช้เวลาถึง 1 นาที', style: TextStyle(color: AppColors.muted, fontSize: 13), textAlign: TextAlign.center),
          ),
        ]),
      );
}

class _Offline extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  final Future<bool> Function() onServer;
  const _Offline({required this.message, required this.onRetry, required this.onServer});
  @override
  Widget build(BuildContext context) => Container(
        color: AppColors.bg,
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          const AppBadge(Icons.wifi_off_rounded),
          const SizedBox(height: 20),
          const Text('เชื่อมต่อไม่ได้', style: TextStyle(color: AppColors.text, fontSize: 22, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Text(message, style: const TextStyle(color: AppColors.muted), textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(AppConfig.server, style: const TextStyle(color: AppColors.muted, fontSize: 12), textAlign: TextAlign.center),
          const SizedBox(height: 24),
          FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: const Text('ลองใหม่')),
          const SizedBox(height: 8),
          TextButton(onPressed: onServer, child: const Text('เปลี่ยนเซิร์ฟเวอร์')),
        ]),
      );
}
