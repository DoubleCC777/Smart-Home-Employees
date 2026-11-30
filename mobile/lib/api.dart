import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiError implements Exception {
  final String message;
  final int status;
  ApiError(this.message, this.status);
  @override
  String toString() => message;
}

/// ตัวเชื่อมต่อ REST API ของหลังบ้าน (ใช้ JWT เดียวกับหน้าเว็บ)
class Api {
  static String base = 'http://10.0.2.2:3000'; // 10.0.2.2 = เครื่องคอมจากใน Android Emulator
  static String? token;
  static Map<String, dynamic>? user;
  static late SharedPreferences _p;

  static Future<void> init() async {
    _p = await SharedPreferences.getInstance();
    base = _p.getString('base') ?? base;
    token = _p.getString('token');
    final u = _p.getString('user');
    if (u != null) user = jsonDecode(u) as Map<String, dynamic>;
  }

  static Future<void> setBase(String url) async {
    base = url.trim().replaceAll(RegExp(r'/+$'), '');
    await _p.setString('base', base);
  }

  static Future<void> logout() async {
    token = null;
    user = null;
    await _p.remove('token');
    await _p.remove('user');
  }

  static String url(String? path) => (path == null || path.isEmpty) ? '' : (path.startsWith('http') ? path : '$base$path');

  static Future<dynamic> _send(String method, String path, {Map<String, dynamic>? query, Object? body}) async {
    final q = query?.map((k, v) => MapEntry(k, '$v'));
    final uri = Uri.parse('$base/api$path').replace(queryParameters: q);
    final headers = {'content-type': 'application/json', if (token != null) 'authorization': 'Bearer $token'};
    try {
      final req = http.Request(method, uri)..headers.addAll(headers);
      if (body != null) req.body = jsonEncode(body);
      final res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 20)));
      final data = res.body.isEmpty ? null : jsonDecode(res.body);
      if (res.statusCode >= 400) {
        if (res.statusCode == 401 && token != null) await logout();
        throw ApiError((data is Map ? data['error'] : null)?.toString() ?? 'เกิดข้อผิดพลาด (${res.statusCode})', res.statusCode);
      }
      return data;
    } on ApiError {
      rethrow;
    } catch (e) {
      throw ApiError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจที่อยู่เซิร์ฟเวอร์และอินเทอร์เน็ต', 0);
    }
  }

  static Future<dynamic> get(String path, {Map<String, dynamic>? query}) => _send('GET', path, query: query);
  static Future<dynamic> post(String path, [Object? body]) => _send('POST', path, body: body ?? {});
  static Future<dynamic> put(String path, Object body) => _send('PUT', path, body: body);

  static Future<void> login(String email, String password) async {
    final r = await post('/auth/login', {'email': email.trim(), 'password': password});
    token = r['token'] as String;
    user = (r['user'] as Map).cast<String, dynamic>();
    await _p.setString('token', token!);
    await _p.setString('user', jsonEncode(user));
  }
}

const modeLabel = {'home': 'อยู่บ้าน', 'away': 'ไม่อยู่บ้าน', 'off': 'ปิดแจ้งเตือน'};
const roleLabel = {'owner': 'เจ้าของบ้าน', 'member': 'สมาชิก', 'guest': 'ผู้เยี่ยม'};

String two(int n) => n.toString().padLeft(2, '0');
String fmtTime(dynamic iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  if (d == null) return '';
  return '${two(d.day)}/${two(d.month)}/${(d.year + 543) % 100} ${two(d.hour)}:${two(d.minute)}';
}

num n(dynamic v) => v is num ? v : (num.tryParse('$v') ?? 0);
String f0(dynamic v) => n(v).round().toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (m) => ',');
String f1(dynamic v) => n(v).toStringAsFixed(1);
