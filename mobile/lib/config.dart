import 'package:shared_preferences/shared_preferences.dart';

/// ค่าตั้งของแอปที่เก็บในเครื่อง: ที่อยู่เซิร์ฟเวอร์ และการล็อกแอปด้วยลายนิ้วมือ/ใบหน้า
class AppConfig {
  static const defaultServer = 'https://smarthome-i6hs.onrender.com';
  static const version = '2.0.0';

  static late SharedPreferences _p;
  static String server = defaultServer;
  static bool lock = false;

  static Future<void> load() async {
    _p = await SharedPreferences.getInstance();
    server = _p.getString('server') ?? defaultServer;
    lock = _p.getBool('lock') ?? false;
  }

  static Future<void> setServer(String value) async {
    server = normalize(value);
    await _p.setString('server', server);
  }

  static Future<void> resetServer() async {
    server = defaultServer;
    await _p.remove('server');
  }

  static Future<void> setLock(bool on) async {
    lock = on;
    await _p.setBool('lock', on);
  }

  /// "smarthome.example.com/resident/" -> "https://smarthome.example.com"
  static String normalize(String value) {
    var s = value.trim();
    if (!RegExp(r'^https?://', caseSensitive: false).hasMatch(s)) s = 'https://$s';
    s = s.replaceAll(RegExp(r'/+$'), '');
    s = s.replaceAll(RegExp(r'/resident$'), '');
    return s;
  }

  static String get residentUrl => '$server/resident/';

  /// หน้าเว็บของระบบเราเอง (เปิดในแอป) — ลิงก์อื่นเปิดด้วยแอป/เบราว์เซอร์ของมือถือ
  static bool sameOrigin(String url) {
    final u = Uri.tryParse(url);
    final b = Uri.tryParse(server);
    if (u == null || b == null) return false;
    return u.scheme == b.scheme && u.host == b.host && u.port == b.port;
  }
}
