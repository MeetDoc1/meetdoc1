import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

class BrandLogo extends StatelessWidget {
  final double size;
  final bool showText;
  final bool isDark;

  const BrandLogo({
    super.key,
    this.size = 36,
    this.showText = true,
    this.isDark = false,
  });

  @override
  Widget build(BuildContext context) {
    final effectiveDark =
        isDark || Theme.of(context).brightness == Brightness.dark;
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          width: size,
          height: size,
          padding: EdgeInsets.all(size * 0.08),
          decoration: BoxDecoration(
            color: const Color(0xFFF9FAF7),
            borderRadius: BorderRadius.circular(size * 0.26),
            border: Border.all(
              color: const Color(0xFF212C61).withValues(alpha: 0.1),
            ),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.06),
                blurRadius: 6,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Image.asset(
            'assets/images/meetdoc-mark.png',
            fit: BoxFit.contain,
          ),
        ),
        if (showText) ...[
          const SizedBox(width: 10),
          RichText(
            text: TextSpan(
              children: [
                TextSpan(
                  text: 'Meet',
                  style: TextStyle(
                    fontSize: size * 0.6,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.5,
                    color: effectiveDark
                        ? Colors.white
                        : AppColors.lightTextTitle,
                  ),
                ),
                TextSpan(
                  text: 'Doc',
                  style: TextStyle(
                    fontSize: size * 0.6,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.5,
                    color: effectiveDark
                        ? AppColors.primaryLight
                        : AppColors.primary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
