import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import '../../state/app_state.dart';
import '../../state/app_state_provider.dart';
import '../../shared/widgets/brand_logo.dart';
import '../patient/patient_shell.dart';
import '../doctor/doctor_shell.dart';
import '../admin/admin_shell.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool _isRegisterMode = false;
  String _registerRole = 'patient'; // 'patient' | 'doctor'
  bool _isLoading = false;
  bool _isGoogleLoading = false;
  bool _obscurePassword = true;
  bool _wasAuthenticated = false;
  bool _hasRedirected = false;
  String? _errorText;
  String? _statusText;
  AppState? _appState;

  final _fullNameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _bmdcController = TextEditingController();
  final _nidController = TextEditingController();
  final _degreesController = TextEditingController();
  final _affiliationController = TextEditingController();
  final _responseController = TextEditingController();
  String _selectedSpecialty = 'Family Medicine & Primary Care';
  String _selectedGender = 'male';
  bool _isInfoRequestMode = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final nextState = AppStateProvider.of(context);
    if (_appState != nextState) {
      _appState?.removeListener(_onAppStateChanged);
      _appState = nextState;
      _wasAuthenticated = nextState.isAuthenticated;
      nextState.addListener(_onAppStateChanged);
    }
  }

  void _onAppStateChanged() {
    if (!mounted || _hasRedirected) return;
    final state = _appState;
    if (state == null) return;
    if (!_wasAuthenticated && state.isAuthenticated) {
      _wasAuthenticated = true;
      _navigateByRole(state.currentRole);
    } else {
      _wasAuthenticated = state.isAuthenticated;
    }
  }

  @override
  void dispose() {
    _appState?.removeListener(_onAppStateChanged);
    _fullNameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _bmdcController.dispose();
    _nidController.dispose();
    _degreesController.dispose();
    _affiliationController.dispose();
    _responseController.dispose();
    super.dispose();
  }

  void _navigateByRole(String role) {
    _hasRedirected = true;
    Widget target;
    if (role == 'doctor') {
      target = const DoctorShell();
    } else if (role == 'admin') {
      target = const AdminShell();
    } else {
      target = const PatientShell();
    }

    Navigator.pushAndRemoveUntil(
      context,
      MaterialPageRoute(builder: (_) => target),
      (route) => false,
    );
  }

  Future<void> _handleSubmit() async {
    final state = AppStateProvider.of(context);
    final email = _emailController.text.trim();
    final password = _passwordController.text;

    setState(() {
      _errorText = null;
      _statusText = null;
    });

    if (email.isEmpty || password.isEmpty) {
      setState(() => _errorText = 'Please enter both email and password.');
      return;
    }

    setState(() => _isLoading = true);

    if (_isRegisterMode) {
      if (_fullNameController.text.trim().isEmpty) {
        setState(() {
          _isLoading = false;
          _errorText = 'Please enter your full name.';
        });
        return;
      }
      if (password.length < 8) {
        setState(() {
          _isLoading = false;
          _errorText = 'Password must be at least 8 characters.';
        });
        return;
      }

      if (_registerRole == 'doctor') {
        if (_bmdcController.text.trim().isEmpty) {
          setState(() {
            _isLoading = false;
            _errorText = 'Please enter your BMDC registration number.';
          });
          return;
        }

        final res = await state.signUpDoctor(
          email: email,
          password: password,
          fullName: _fullNameController.text.trim(),
          phone: _phoneController.text.trim(),
          bmdcRegNumber: _bmdcController.text.trim(),
          nidNumber: _nidController.text.trim(),
          specialty: _selectedSpecialty,
          degrees: _degreesController.text.trim(),
          affiliation: _affiliationController.text.trim(),
          gender: _selectedGender,
        );

        if (!mounted) return;
        setState(() => _isLoading = false);

        if (!res.success) {
          setState(
            () => _errorText = res.error ?? 'Doctor registration request failed.',
          );
          return;
        }

        _fullNameController.clear();
        _phoneController.clear();
        _emailController.clear();
        _passwordController.clear();
        _bmdcController.clear();
        _nidController.clear();
        _degreesController.clear();
        _affiliationController.clear();
        setState(() {
          _statusText =
              'Doctor registration request submitted! An administrator will verify your BMDC credentials and approve your account before login.';
          _isRegisterMode = false;
        });
        return;
      }

      final res = await state.signUpPatient(
        email: email,
        password: password,
        fullName: _fullNameController.text.trim(),
        phone: _phoneController.text.trim(),
      );

      if (!mounted) return;
      setState(() => _isLoading = false);

      if (!res.success) {
        setState(() => _errorText = res.error ?? 'Registration failed.');
        return;
      }

      if (res.message == 'verify_email') {
        setState(() {
          _statusText = 'Account created! Please check your email inbox to verify before signing in.';
          _isRegisterMode = false;
        });
        return;
      }

      _navigateByRole(state.currentRole);
    } else {
      final res = await state.signIn(email, password);
      if (!mounted) return;
      setState(() => _isLoading = false);

      if (res.message == 'info_requested' &&
          state.pendingInfoRequestApp != null) {
        final app = state.pendingInfoRequestApp!;
        _phoneController.text = app.phone;
        _bmdcController.text = app.bmdcRegNumber;
        _nidController.text = app.nidNumber ?? '';
        _degreesController.text = app.degrees;
        _affiliationController.text = app.affiliation;
        _responseController.clear();
        setState(() {
          _isInfoRequestMode = true;
          _errorText = null;
        });
        return;
      }

      if (!res.success) {
        setState(() => _errorText = res.error ?? 'Authentication failed.');
        return;
      }

      _navigateByRole(state.currentRole);
    }
  }

  Future<void> _handleResubmitInfoRequest() async {
    final state = AppStateProvider.of(context);
    final app = state.pendingInfoRequestApp;
    if (app == null) return;

    setState(() {
      _isLoading = true;
      _errorText = null;
    });

    final res = await state.resubmitDoctorApplication(
      applicationId: app.id,
      applicantResponse: _responseController.text.trim(),
      phone: _phoneController.text.trim(),
      bmdcRegNumber: _bmdcController.text.trim(),
      nidNumber: _nidController.text.trim(),
      degrees: _degreesController.text.trim(),
      affiliation: _affiliationController.text.trim(),
    );

    if (!mounted) return;
    setState(() => _isLoading = false);

    if (!res.success) {
      setState(() => _errorText = res.error ?? 'Failed to resubmit application.');
      return;
    }

    setState(() {
      _isInfoRequestMode = false;
      _statusText =
          'Your updated information has been sent back to Admin for verification.';
    });
  }

  Future<void> _handleGoogleSignIn() async {
    final state = AppStateProvider.of(context);
    setState(() {
      _errorText = null;
      _statusText = null;
      _isGoogleLoading = true;
    });

    final res = await state.signInWithGoogle();
    if (!mounted) return;
    setState(() => _isGoogleLoading = false);

    if (!res.success) {
      setState(() => _errorText = res.error ?? 'Google sign-in failed.');
      return;
    }

    if (res.message == 'oauth_launched') {
      setState(() {
        _statusText = state.language == 'bn'
            ? 'গুগল লগইন সম্পূর্ণ করতে ব্রাউজার খুলছে...'
            : 'Complete Google sign-in in the browser window to continue.';
      });
    }
  }

  InputDecoration _pillDecoration({
    required String hint,
    required IconData icon,
    required bool isDark,
    Widget? suffix,
  }) {
    final borderColor = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final fillColor = isDark ? AppColors.darkCardAlt : AppColors.lightBg;
    final focusColor = isDark ? AppColors.primaryLight : AppColors.primary;
    final hintColor = isDark
        ? AppColors.darkTextMuted
        : AppColors.lightTextMuted;

    final baseBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(999),
      borderSide: BorderSide(color: borderColor, width: 1.2),
    );
    return InputDecoration(
      hintText: hint,
      hintStyle: TextStyle(color: hintColor, fontSize: 14),
      prefixIcon: Icon(icon, size: 19, color: hintColor),
      suffixIcon: suffix,
      filled: true,
      fillColor: fillColor,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
      border: baseBorder,
      enabledBorder: baseBorder,
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(999),
        borderSide: BorderSide(color: focusColor, width: 1.6),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = AppStateProvider.of(context);
    final lang = state.language;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final sheetBg = isDark ? AppColors.darkCard : AppColors.lightCard;
    final titleColor = isDark
        ? AppColors.darkTextTitle
        : AppColors.lightTextTitle;
    final mutedColor = isDark
        ? AppColors.darkTextMuted
        : AppColors.lightTextMuted;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final primaryColor = isDark ? AppColors.primaryLight : AppColors.primary;
    final primaryDisabled =
        _isLoading || _isGoogleLoading || !state.isAuthConfigured;

    return Scaffold(
      backgroundColor: sheetBg,
      body: Stack(
        children: [
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 290,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(0, -1.1),
                  radius: 1.25,
                  colors: isDark
                      ? [
                          const Color(0x385E9D0C),
                          const Color(0x47212C61),
                          sheetBg,
                        ]
                      : [
                          const Color(0x2E5E9D0C),
                          const Color(0x1F212C61),
                          sheetBg,
                        ],
                  stops: const [0.0, 0.42, 1.0],
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: false,
            child: Column(
              children: [
                // Seamless Top Brand Header
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
                  child: Row(
                    children: [
                      if (Navigator.canPop(context))
                        IconButton(
                          tooltip: 'Back',
                          icon: Icon(
                            Icons.arrow_back_ios_new_rounded,
                            size: 18,
                            color: titleColor,
                          ),
                          onPressed: () => Navigator.maybePop(context),
                        )
                      else
                        const SizedBox(width: 48),
                      const Expanded(child: Center(child: BrandLogo(size: 30))),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            tooltip: 'Switch Language',
                            icon: Text(
                              lang == 'bn' ? 'ENG' : 'বাং',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                                color: titleColor,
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
                              size: 19,
                              color: titleColor,
                            ),
                            onPressed: () => state.toggleTheme(),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                // Borderless Form Area on MeetDoc Surface
                Expanded(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Mixed-weight editorial heading
                        if (lang == 'bn')
                          Text(
                            _isRegisterMode
                                ? 'নতুন অ্যাকাউন্ট'
                                : 'মিটডক-এ স্বাগতম',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 23,
                              fontWeight: FontWeight.w700,
                              color: titleColor,
                              letterSpacing: -0.4,
                            ),
                          )
                        else
                          RichText(
                            textAlign: TextAlign.center,
                            text: TextSpan(
                              style: const TextStyle(
                                fontSize: 24,
                                letterSpacing: -0.5,
                              ),
                              children: _isRegisterMode
                                  ? [
                                      TextSpan(
                                        text: 'Create your ',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w400,
                                          color: mutedColor,
                                        ),
                                      ),
                                      TextSpan(
                                        text: 'account',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w700,
                                          color: titleColor,
                                        ),
                                      ),
                                    ]
                                  : [
                                      TextSpan(
                                        text: 'Welcome ',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w400,
                                          color: mutedColor,
                                        ),
                                      ),
                                      TextSpan(
                                        text: 'back',
                                        style: TextStyle(
                                          fontWeight: FontWeight.w700,
                                          color: titleColor,
                                        ),
                                      ),
                                    ],
                            ),
                          ),
                        const SizedBox(height: 18),

                        if (_errorText != null)
                          Container(
                            padding: const EdgeInsets.all(10),
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? const Color(0xFFF43F5E)
                                        .withValues(alpha: 0.14)
                                  : const Color(0xFFFFE4E6),
                              border: Border.all(
                                color: const Color(0xFFF43F5E),
                              ),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Text(
                              _errorText!,
                              style: TextStyle(
                                fontSize: 12.5,
                                color: isDark
                                    ? const Color(0xFFFECDD3)
                                    : const Color(0xFF9F1239),
                              ),
                            ),
                          ),

                        if (_statusText != null)
                          Container(
                            padding: const EdgeInsets.all(10),
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: primaryColor.withValues(alpha: 0.12),
                              border: Border.all(
                                color: primaryColor.withValues(alpha: 0.4),
                              ),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Text(
                              _statusText!,
                              style: TextStyle(
                                fontSize: 12.5,
                                color: primaryColor,
                              ),
                            ),
                          ),

                        if (_isInfoRequestMode &&
                            state.pendingInfoRequestApp != null) ...[
                          Container(
                            padding: const EdgeInsets.all(12),
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: AppColors.warning.withValues(alpha: 0.14),
                              border: Border.all(color: AppColors.warning),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Additional Information Requested by Admin',
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 13,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  state.pendingInfoRequestApp!
                                          .infoRequestMessage ??
                                      'Please update the requested details below.',
                                  style: const TextStyle(fontSize: 12.5),
                                ),
                              ],
                            ),
                          ),
                          TextField(
                            controller: _bmdcController,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'BMDC License ID',
                              icon: Icons.verified_user_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _nidController,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'NID Number',
                              icon: Icons.badge_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _phoneController,
                            keyboardType: TextInputType.phone,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'Phone',
                              icon: Icons.phone_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _degreesController,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'Degrees',
                              icon: Icons.school_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _affiliationController,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'Hospital / Clinic Affiliation',
                              icon: Icons.business_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _responseController,
                            maxLines: 3,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: InputDecoration(
                              hintText: 'Your response to Admin...',
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(16),
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          SizedBox(
                            height: 48,
                            child: FilledButton(
                              onPressed: _isLoading
                                  ? null
                                  : _handleResubmitInfoRequest,
                              child: Text(
                                _isLoading
                                    ? 'Submitting...'
                                    : 'Resubmit for Admin Review',
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                          TextButton(
                            onPressed: () async {
                              await state.signOut();
                              if (!mounted) return;
                              setState(() => _isInfoRequestMode = false);
                            },
                            child: const Text('Cancel & Sign Out'),
                          ),
                        ] else ...[
                        if (_isRegisterMode) ...[
                          // Role Selector: Patient vs Doctor
                          Container(
                            padding: const EdgeInsets.all(4),
                            margin: const EdgeInsets.only(bottom: 12),
                            decoration: BoxDecoration(
                              color: isDark
                                  ? AppColors.darkCardAlt
                                  : AppColors.lightBg,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: borderColor),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => setState(() {
                                      _registerRole = 'patient';
                                      _errorText = null;
                                      _statusText = null;
                                    }),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 9,
                                      ),
                                      decoration: BoxDecoration(
                                        color: _registerRole == 'patient'
                                            ? primaryColor
                                            : Colors.transparent,
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Icon(
                                            Icons.person_outline,
                                            size: 16,
                                            color: _registerRole == 'patient'
                                                ? Colors.white
                                                : mutedColor,
                                          ),
                                          const SizedBox(width: 6),
                                          Text(
                                            lang == 'bn' ? 'রোগী' : 'Patient',
                                            style: TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.w600,
                                              color: _registerRole == 'patient'
                                                  ? Colors.white
                                                  : mutedColor,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                                Expanded(
                                  child: GestureDetector(
                                    onTap: () => setState(() {
                                      _registerRole = 'doctor';
                                      _errorText = null;
                                      _statusText = null;
                                    }),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 9,
                                      ),
                                      decoration: BoxDecoration(
                                        color: _registerRole == 'doctor'
                                            ? primaryColor
                                            : Colors.transparent,
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                      child: Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Icon(
                                            Icons.medical_services_outlined,
                                            size: 16,
                                            color: _registerRole == 'doctor'
                                                ? Colors.white
                                                : mutedColor,
                                          ),
                                          const SizedBox(width: 6),
                                          Text(
                                            lang == 'bn' ? 'ডাক্তার' : 'Doctor',
                                            style: TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.w600,
                                              color: _registerRole == 'doctor'
                                                  ? Colors.white
                                                  : mutedColor,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (_registerRole == 'doctor')
                            Container(
                              padding: const EdgeInsets.all(10),
                              margin: const EdgeInsets.only(bottom: 12),
                              decoration: BoxDecoration(
                                color: primaryColor.withValues(alpha: 0.08),
                                border: Border.all(
                                  color: primaryColor.withValues(alpha: 0.3),
                                ),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Text(
                                lang == 'bn'
                                    ? 'ডাক্তার নিবন্ধন আবেদন অ্যাডমিন যাচাই ও অনুমোদনের পর সক্রিয় হবে।'
                                    : 'Your doctor request will be sent to Admin for BMDC approval before login.',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: titleColor,
                                ),
                              ),
                            ),
                          TextField(
                            controller: _fullNameController,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: _registerRole == 'doctor'
                                  ? 'Dr. Full name'
                                  : 'Full name',
                              icon: Icons.person_outline,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _phoneController,
                            keyboardType: TextInputType.phone,
                            style: TextStyle(color: titleColor, fontSize: 14),
                            decoration: _pillDecoration(
                              hint: 'Phone (optional)',
                              icon: Icons.phone_outlined,
                              isDark: isDark,
                            ),
                          ),
                          const SizedBox(height: 10),
                          if (_registerRole == 'doctor') ...[
                            TextField(
                              controller: _bmdcController,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'BMDC License ID (e.g. A-58210)',
                                icon: Icons.verified_user_outlined,
                                isDark: isDark,
                              ),
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _nidController,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'NID Number (e.g. 1990123456789)',
                                icon: Icons.badge_outlined,
                                isDark: isDark,
                              ),
                            ),
                            const SizedBox(height: 10),
                            DropdownButtonFormField<String>(
                              initialValue: _selectedSpecialty,
                              isExpanded: true,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'Specialty',
                                icon: Icons.local_hospital_outlined,
                                isDark: isDark,
                              ),
                              items: (state.specialties.isNotEmpty
                                      ? state.specialties
                                          .map((s) => s['name']?.toString() ?? '')
                                          .where((s) => s.isNotEmpty)
                                          .toSet()
                                          .toList()
                                      : const [
                                          'Family Medicine & Primary Care',
                                          'Pediatrics (Child Health)',
                                          'Dermatology & Skin Care',
                                          'Mental Health & Therapy',
                                          'Cardiology & Heart Health',
                                          'Women’s Health & OB-GYN',
                                          'Urgent Care & Infections',
                                          'Neurology',
                                        ])
                                  .map(
                                    (spec) => DropdownMenuItem(
                                      value: spec,
                                      child: Text(
                                        spec,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  )
                                  .toList(),
                              onChanged: (val) {
                                if (val != null) {
                                  setState(() => _selectedSpecialty = val);
                                }
                              },
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _degreesController,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'Degrees (e.g. MBBS, FCPS)',
                                icon: Icons.school_outlined,
                                isDark: isDark,
                              ),
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _affiliationController,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'Hospital / Clinic Affiliation (optional)',
                                icon: Icons.business_outlined,
                                isDark: isDark,
                              ),
                            ),
                            const SizedBox(height: 10),
                            DropdownButtonFormField<String>(
                              initialValue: _selectedGender,
                              style: TextStyle(color: titleColor, fontSize: 14),
                              decoration: _pillDecoration(
                                hint: 'Gender',
                                icon: Icons.wc_outlined,
                                isDark: isDark,
                              ),
                              items: const [
                                DropdownMenuItem(
                                  value: 'male',
                                  child: Text('Male'),
                                ),
                                DropdownMenuItem(
                                  value: 'female',
                                  child: Text('Female'),
                                ),
                              ],
                              onChanged: (val) {
                                if (val != null) {
                                  setState(() => _selectedGender = val);
                                }
                              },
                            ),
                            const SizedBox(height: 10),
                          ],
                        ],

                        TextField(
                          controller: _emailController,
                          keyboardType: TextInputType.emailAddress,
                          style: TextStyle(color: titleColor, fontSize: 14),
                          decoration: _pillDecoration(
                            hint: 'Email address',
                            icon: Icons.email_outlined,
                            isDark: isDark,
                          ),
                        ),
                        const SizedBox(height: 10),

                        TextField(
                          controller: _passwordController,
                          obscureText: _obscurePassword,
                          style: TextStyle(color: titleColor, fontSize: 14),
                          decoration: _pillDecoration(
                            hint: 'Password',
                            icon: Icons.lock_outline,
                            isDark: isDark,
                            suffix: IconButton(
                              icon: Icon(
                                _obscurePassword
                                    ? Icons.visibility
                                    : Icons.visibility_off,
                                size: 19,
                                color: mutedColor,
                              ),
                              onPressed: () => setState(
                                () => _obscurePassword = !_obscurePassword,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 16),

                        // Luminous Teal-to-Sky Gradient Pill Primary CTA
                        Container(
                          height: 48,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(999),
                            gradient: primaryDisabled
                                ? LinearGradient(
                                    colors: [
                                      AppColors.primary.withValues(alpha: 0.45),
                                      AppColors.primaryDark.withValues(
                                        alpha: 0.45,
                                      ),
                                    ],
                                  )
                                : const LinearGradient(
                                    colors: [
                                      Color(0xFF5E9D0C),
                                      Color(0xFF417304),
                                    ],
                                  ),
                            boxShadow: primaryDisabled
                                ? null
                                : [
                                    BoxShadow(
                                      color: const Color(0xFF497F06)
                                          .withValues(alpha: 0.3),
                                      blurRadius: 18,
                                      offset: const Offset(0, 7),
                                    ),
                                  ],
                          ),
                          child: Material(
                            color: Colors.transparent,
                            child: InkWell(
                              borderRadius: BorderRadius.circular(999),
                              onTap: primaryDisabled ? null : _handleSubmit,
                              child: Center(
                                child: _isLoading
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : Text(
                                        _isRegisterMode
                                            ? (_registerRole == 'doctor'
                                                  ? 'Submit Doctor Request'
                                                  : 'Create Account')
                                            : 'Sign In',
                                        style: const TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),

                        if (!_isRegisterMode || _registerRole == 'patient') ...[
                          Row(
                            children: [
                              Expanded(child: Divider(color: borderColor)),
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                ),
                                child: Text(
                                  lang == 'bn' ? 'অথবা' : 'OR',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    letterSpacing: 0.8,
                                    color: mutedColor,
                                  ),
                                ),
                              ),
                              Expanded(child: Divider(color: borderColor)),
                            ],
                          ),
                          const SizedBox(height: 12),

                          // Clean Neutral Pill Google OAuth Button
                          SizedBox(
                            width: double.infinity,
                            height: 48,
                            child: OutlinedButton.icon(
                              onPressed: primaryDisabled
                                  ? null
                                  : _handleGoogleSignIn,
                              icon: _isGoogleLoading
                                  ? SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: primaryColor,
                                      ),
                                    )
                                  : const _GoogleLogoMark(size: 18),
                              label: Text(
                                lang == 'bn'
                                    ? 'গুগল দিয়ে চালিয়ে যান'
                                    : 'Continue with Google',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: titleColor,
                                ),
                              ),
                              style: OutlinedButton.styleFrom(
                                backgroundColor: isDark
                                    ? AppColors.darkCardAlt
                                    : Colors.white,
                                side: BorderSide(color: borderColor, width: 1.2),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(999),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 12),
                        ],

                        Center(
                          child: TextButton(
                            onPressed: () {
                              setState(() {
                                _isRegisterMode = !_isRegisterMode;
                                _errorText = null;
                                _statusText = null;
                              });
                            },
                            child: Text(
                              _isRegisterMode
                                  ? 'Have an account? Sign in'
                                  : 'New here? Create account',
                              style: TextStyle(
                                color: primaryColor,
                                fontWeight: FontWeight.w600,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ),
                        ],
                      ],
                    ),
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

class _GoogleLogoMark extends StatelessWidget {
  final double size;

  const _GoogleLogoMark({this.size = 18});

  @override
  Widget build(BuildContext context) {
    return CustomPaint(size: Size.square(size), painter: _GoogleLogoPainter());
  }
}

class _GoogleLogoPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final stroke = size.width * 0.2;
    final rect = Rect.fromCircle(
      center: center,
      radius: (size.width - stroke) / 2,
    );

    Paint arcPaint(Color color) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.butt;

    // Top-right / right blue arc + horizontal bar
    canvas.drawArc(rect, -0.2, 1.15, false, arcPaint(const Color(0xFF4285F4)));
    // Bottom green arc
    canvas.drawArc(rect, 0.95, 1.5, false, arcPaint(const Color(0xFF34A853)));
    // Left yellow arc
    canvas.drawArc(rect, 2.45, 1.35, false, arcPaint(const Color(0xFFFBBC05)));
    // Top red arc
    canvas.drawArc(rect, 3.8, 1.75, false, arcPaint(const Color(0xFFEA4335)));

    // Blue horizontal crossbar of the "G"
    final barPaint = Paint()
      ..color = const Color(0xFF4285F4)
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.butt;
    canvas.drawLine(
      Offset(center.dx, center.dy),
      Offset(size.width - stroke * 0.35, center.dy),
      barPaint,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
