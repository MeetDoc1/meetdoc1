import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';
import '../../state/app_state_provider.dart';
import '../../shared/widgets/brand_logo.dart';
import '../auth/login_screen.dart';

class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppStateProvider.of(context);
    final lang = state.language;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final scaffoldBg = Theme.of(context).scaffoldBackgroundColor;
    final cardBg = Theme.of(context).cardTheme.color ?? AppColors.lightCard;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final mutedColor = isDark
        ? AppColors.darkTextMuted
        : AppColors.lightTextMuted;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            // Header with Language & Theme toggles
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 14, 16, 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const BrandLogo(size: 36),
                  Row(
                    children: [
                      IconButton(
                        tooltip: 'Switch Language',
                        icon: Text(
                          lang == 'bn' ? 'ENG' : 'বাং',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                          ),
                        ),
                        onPressed: () => state.toggleLanguage(),
                      ),
                      IconButton(
                        tooltip: 'Toggle Theme',
                        icon: Icon(
                          state.themeMode == ThemeMode.light
                              ? Icons.dark_mode_outlined
                              : Icons.light_mode_outlined,
                          size: 20,
                        ),
                        onPressed: () => state.toggleTheme(),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            // Scrollable Full-Width Edge-Faded Consultation Banner + Content
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.only(bottom: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Full-width screen banner with smooth corner & edge fadeout into scaffoldBg
                    SizedBox(
                      width: double.infinity,
                      child: AspectRatio(
                        aspectRatio: 16 / 10,
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Image.asset(
                              'assets/images/bd-consult-banner.jpg',
                              fit: BoxFit.cover,
                              alignment: const Alignment(0, -0.2),
                            ),
                            // Horizontal edge fadeout
                            DecoratedBox(
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.centerLeft,
                                  end: Alignment.centerRight,
                                  colors: [
                                    scaffoldBg,
                                    scaffoldBg.withValues(alpha: 0.0),
                                    scaffoldBg.withValues(alpha: 0.0),
                                    scaffoldBg,
                                  ],
                                  stops: const [0.0, 0.1, 0.9, 1.0],
                                ),
                              ),
                            ),
                            // Vertical top/bottom & corner radial fadeout
                            DecoratedBox(
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [
                                    scaffoldBg.withValues(alpha: 0.85),
                                    scaffoldBg.withValues(alpha: 0.0),
                                    scaffoldBg.withValues(alpha: 0.0),
                                    scaffoldBg,
                                  ],
                                  stops: const [0.0, 0.16, 0.65, 1.0],
                                ),
                              ),
                            ),
                            DecoratedBox(
                              decoration: BoxDecoration(
                                gradient: RadialGradient(
                                  center: Alignment.center,
                                  radius: 0.85,
                                  colors: [
                                    Colors.transparent,
                                    scaffoldBg.withValues(alpha: 0.35),
                                    scaffoldBg,
                                  ],
                                  stops: const [0.58, 0.82, 1.0],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),

                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? AppColors.darkCardAlt
                                  : AppColors.primaryContainer,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                color: isDark
                                    ? AppColors.primaryLight.withValues(
                                        alpha: 0.4,
                                      )
                                    : AppColors.primary.withValues(alpha: 0.25),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 8,
                                  height: 8,
                                  decoration: const BoxDecoration(
                                    color: AppColors.success,
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  lang == 'bn'
                                      ? 'বিএমডিসি যাচাইকৃত • ২০ মি. কনসাল্ট'
                                      : 'BMDC Verified • 20-Min Consults',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: isDark
                                        ? AppColors.primaryLight
                                        : AppColors.primary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),

                          Text(
                            AppTranslations.get('welcome', lang),
                            style: const TextStyle(
                              fontSize: 26,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.6,
                              height: 1.15,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            AppTranslations.get('welcomeDesc', lang),
                            style: TextStyle(
                              fontSize: 13.5,
                              height: 1.5,
                              color: mutedColor,
                            ),
                          ),
                          const SizedBox(height: 18),

                          _buildCapabilityCard(
                            icon: Icons.verified_user_rounded,
                            title: lang == 'bn'
                                ? 'বিএমডিসি নিবন্ধিত বিশেষজ্ঞ'
                                : 'BMDC-Registered Specialists',
                            subtitle: lang == 'bn'
                                ? 'স্বচ্ছ পরামর্শ ফি ও অভিজ্ঞতার বিবরণ'
                                : 'Upfront ৳ consultation fees and verified credentials',
                            cardBg: cardBg,
                            borderColor: borderColor,
                            mutedColor: mutedColor,
                          ),
                          const SizedBox(height: 10),
                          _buildCapabilityCard(
                            icon: Icons.schedule_rounded,
                            title: lang == 'bn'
                                ? '৭ দিনের স্লট ও সহজ পেমেন্ট'
                                : '7-Day Slots & Local Checkout',
                            subtitle: lang == 'bn'
                                ? 'বিকাশ, নগদ বা কার্ডে তাৎক্ষণিক বুকিং'
                                : '20-minute appointments with bKash, Nagad & Card',
                            cardBg: cardBg,
                            borderColor: borderColor,
                            mutedColor: mutedColor,
                          ),
                          const SizedBox(height: 10),
                          _buildCapabilityCard(
                            icon: Icons.medical_information_rounded,
                            title: lang == 'bn'
                                ? 'CuraAI ট্রায়াজ ও ডিজিটাল প্রেসক্রিপশন'
                                : 'CuraAI Triage & Digital e-Rx Vault',
                            subtitle: lang == 'bn'
                                ? 'প্রাথমিক উপসর্গ বিশ্লেষণ ও সুরক্ষিত স্বাস্থ্য রেকর্ড'
                                : 'Symptom guidance paired with encrypted health records',
                            cardBg: cardBg,
                            borderColor: borderColor,
                            mutedColor: mutedColor,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // Pinned Primary CTA
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
              child: SizedBox(
                width: double.infinity,
                height: 52,
                child: FilledButton(
                  onPressed: () {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => const LoginScreen()),
                    );
                  },
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        AppTranslations.get('getStarted', lang),
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(width: 8),
                      const Icon(Icons.arrow_forward_rounded, size: 18),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCapabilityCard({
    required IconData icon,
    required String title,
    required String subtitle,
    required Color cardBg,
    required Color borderColor,
    required Color mutedColor,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: borderColor),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, size: 19, color: AppColors.primary),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.35,
                    color: mutedColor,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
