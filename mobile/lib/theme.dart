import 'package:flutter/material.dart';

/// สีเดียวกับเว็บลูกบ้าน (กระจกฝ้าโทนอุ่น)
class AppColors {
  static const bg = Color(0xFF24170F);
  static const bgLight = Color(0xFFF4E6DA);
  static const brand = Color(0xFFFF6B35);
  static const text = Color(0xFFFFF8F3);
  static const muted = Color(0xB3FFF8F3);
  static const card = Color(0x6B4A2F22);
  static const border = Color(0x33FFFFFF);
  static const gradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFFFF8A4C), Color(0xFFF0582A), Color(0xFFD8431F)],
    stops: [0, 0.55, 1],
  );
}

ThemeData appTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: AppColors.brand, brightness: Brightness.dark).copyWith(
    primary: AppColors.brand,
    surface: const Color(0xFF2E1E15),
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.bg,
    appBarTheme: const AppBarTheme(backgroundColor: AppColors.bg, foregroundColor: AppColors.text, elevation: 0, centerTitle: false),
    cardTheme: const CardThemeData(color: AppColors.card, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(20)), side: BorderSide(color: AppColors.border))),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: const StadiumBorder())),
    inputDecorationTheme: const InputDecorationTheme(
      filled: true,
      fillColor: Color(0x1AFFFFFF),
      border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(16)), borderSide: BorderSide(color: AppColors.border)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(16)), borderSide: BorderSide(color: AppColors.border)),
    ),
  );
}

/// วงกลมไล่เฉดส้มพร้อมไอคอน (เหมือน .app-badge บนเว็บ)
class AppBadge extends StatelessWidget {
  final IconData icon;
  final double size;
  const AppBadge(this.icon, {super.key, this.size = 72});
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          gradient: AppColors.gradient,
          borderRadius: BorderRadius.circular(size * 0.32),
          boxShadow: const [BoxShadow(color: Color(0x66F0582A), blurRadius: 28, offset: Offset(0, 12))],
        ),
        child: Icon(icon, color: Colors.white, size: size * 0.46),
      );
}
