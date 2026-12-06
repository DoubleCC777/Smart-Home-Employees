import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:path_provider/path_provider.dart';
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import 'config.dart';
import 'lock.dart';
import 'screens/discover.dart';
import 'screens/scan.dart';
import 'shell.dart';

class BridgeError implements Exception {
  final String message;
  BridgeError(this.message);
  @override
  String toString() => message;
}

/// สะพานระหว่างเว็บลูกบ้านกับมือถือ
/// เว็บส่ง: SmartHomeNative.postMessage(JSON {id, action, payload}) — ดู resident-web/src/utils/native.ts
/// แอปตอบ: window.__nativeResolve(id, ok, data)
class NativeBridge {
  final WebShellState shell;
  NativeBridge(this.shell);

  BuildContext get _ctx => shell.context;

  Future<void> handle(String raw) async {
    Map<String, dynamic> m;
    try {
      m = (jsonDecode(raw) as Map).cast<String, dynamic>();
    } catch (_) {
      return;
    }
    final id = '${m['id']}';
    final action = '${m['action']}';
    final payload = (m['payload'] is Map) ? (m['payload'] as Map).cast<String, dynamic>() : <String, dynamic>{};
    // รับคำสั่งเฉพาะจากหน้าเว็บของระบบเราเอง
    if (!await shell.currentPageIsOurs()) return;
    try {
      final result = await _run(action, payload);
      await shell.reply(id, true, result);
    } catch (e) {
      await shell.reply(id, false, e is BridgeError ? e.message : 'แอปทำรายการไม่สำเร็จ: $e');
    }
  }

  Future<Object?> _run(String action, Map<String, dynamic> p) async {
    switch (action) {
      case 'appInfo':
        return {
          'version': AppConfig.version,
          'platform': Platform.isIOS ? 'ios' : 'android',
          'server': AppConfig.server,
          'lock': AppConfig.lock,
          'lockAvailable': await AppLock.available(),
        };

      case 'setAppLock':
        final on = p['on'] == true;
        if (on) {
          if (!await AppLock.available()) throw BridgeError('มือถือนี้ยังไม่ได้ตั้งลายนิ้วมือ ใบหน้า หรือรหัสหน้าจอ');
          if (!await AppLock.authenticate('ยืนยันเพื่อเปิดการล็อกแอป')) throw BridgeError('ยืนยันตัวตนไม่สำเร็จ');
        }
        await AppConfig.setLock(on);
        return {'lock': on};

      case 'changeServer':
        return {'changed': await shell.changeServer()};

      case 'theme':
        shell.setLight(p['light'] == true);
        return null;

      case 'haptic':
        await HapticFeedback.lightImpact();
        return null;

      case 'copy':
        await Clipboard.setData(ClipboardData(text: '${p['text'] ?? ''}'));
        return null;

      case 'share':
        await Share.share('${p['text'] ?? ''}', subject: p['title']?.toString());
        return null;

      case 'openExternal':
        final u = Uri.tryParse('${p['url'] ?? ''}');
        if (u == null || !await launchUrl(u, mode: LaunchMode.externalApplication)) throw BridgeError('เปิดลิงก์ไม่ได้');
        return null;

      case 'saveFile':
        final dir = await getTemporaryDirectory();
        final name = '${p['name'] ?? 'file'}'.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
        final file = File('${dir.path}/$name');
        await file.writeAsBytes(base64Decode('${p['base64'] ?? ''}'));
        await Share.shareXFiles([XFile(file.path, mimeType: '${p['mime'] ?? 'application/octet-stream'}', name: name)], subject: name);
        return null;

      case 'printHtml':
        final html = '${p['html'] ?? ''}';
        if (html.isEmpty) throw BridgeError('ไม่มีเนื้อหาให้พิมพ์');
        await Printing.layoutPdf(
          name: '${p['name'] ?? 'Smart Home'}',
          onLayout: (format) => Printing.convertHtml(format: format, html: html),
        );
        return null;

      case 'location':
        return _location();

      case 'scanQr':
        final text = await Navigator.of(_ctx).push<String>(
          MaterialPageRoute(builder: (_) => ScanScreen(title: '${p['title'] ?? 'สแกน QR'}')),
        );
        return text == null ? null : {'text': text};

      case 'discover':
        final houseId = '${p['houseId'] ?? ''}';
        final token = '${p['token'] ?? ''}';
        if (houseId.isEmpty || token.isEmpty) throw BridgeError('เลือกบ้านและเข้าสู่ระบบก่อน');
        final paired = await Navigator.of(_ctx).push<int>(
          MaterialPageRoute(builder: (_) => DiscoverScreen(houseId: houseId, token: token)),
        );
        return {'paired': paired ?? 0};

      default:
        throw BridgeError('แอปรุ่นนี้ยังทำ "$action" ไม่ได้ — อัปเดตแอปเป็นรุ่นล่าสุด');
    }
  }

  Future<Map<String, double>> _location() async {
    if (!await Geolocator.isLocationServiceEnabled()) throw BridgeError('เปิดบริการตำแหน่ง (GPS) ในมือถือก่อน');
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
      throw BridgeError('ยังไม่อนุญาตให้แอปใช้ตำแหน่ง — อนุญาตได้ที่การตั้งค่ามือถือ › แอป › Smart Home');
    }
    final pos = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
    );
    return {'lat': pos.latitude, 'lng': pos.longitude, 'accuracy': pos.accuracy};
  }
}
