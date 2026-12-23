import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_translations.dart';
import '../../core/supabase/supabase_config.dart';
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
  bool _isLoading = false;
  bool _obscurePassword = true;
  String? _errorText;
  String? _statusText;

  final _fullNameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  @override
  void dispose() {
    _fullNameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _navigateByRole(String role) {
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

      if (!res.success) {
        setState(() => _errorText = res.error ?? 'Authentication failed.');
        return;
      }

      _navigateByRole(state.currentRole);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppStateProvider.of(context);
    final lang = state.language;

    return Scaffold(
      appBar: AppBar(
        title: const BrandLogo(size: 28),
        actions: [
          IconButton(
            icon: Text(
              lang == 'bn' ? 'ENG' : 'বাং',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            onPressed: () => state.toggleLanguage(),
          ),
          IconButton(
            icon: Icon(
              state.themeMode == ThemeMode.light
                  ? Icons.dark_mode_outlined
                  : Icons.light_mode_outlined,
            ),
            onPressed: () => state.toggleTheme(),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _isRegisterMode
                    ? (lang == 'bn' ? 'নতুন রোগী অ্যাকাউন্ট' : 'Create Patient Account')
                    : AppTranslations.get('login', lang),
                style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 6),
              Text(
                _isRegisterMode
                    ? 'Register with Supabase Auth. Doctor accounts are provisioned by administrators.'
                    : 'Sign in with your Supabase credentials. Your role (Patient / Doctor / Admin) is resolved automatically.',
                style: const TextStyle(fontSize: 13, color: AppColors.lightTextMuted),
              ),
              const SizedBox(height: 16),

              if (!SupabaseConfig.isConfigured)
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: Colors.amber.withValues(alpha: 0.15),
                    border: Border.all(color: Colors.amber),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Text(
                    'Supabase credentials missing. Run with --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...',
                    style: TextStyle(fontSize: 12, color: Colors.brown),
                  ),
                ),

              if (_errorText != null)
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: Colors.red.withValues(alpha: 0.1),
                    border: Border.all(color: Colors.redAccent),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(_errorText!, style: const TextStyle(fontSize: 13, color: Colors.red)),
                ),

              if (_statusText != null)
                Container(
                  padding: const EdgeInsets.all(12),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: Colors.green.withValues(alpha: 0.1),
                    border: Border.all(color: Colors.green),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(_statusText!, style: const TextStyle(fontSize: 13, color: Colors.green)),
                ),

              if (_isRegisterMode) ...[
                TextField(
                  controller: _fullNameController,
                  decoration: const InputDecoration(
                    labelText: 'Full Name',
                    prefixIcon: Icon(Icons.person_outline),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _phoneController,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(
                    labelText: 'Phone Number (Optional)',
                    prefixIcon: Icon(Icons.phone_outlined),
                  ),
                ),
                const SizedBox(height: 12),
              ],

              TextField(
                controller: _emailController,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(
                  labelText: 'Email Address',
                  prefixIcon: Icon(Icons.email_outlined),
                ),
              ),
              const SizedBox(height: 12),

              TextField(
                controller: _passwordController,
                obscureText: _obscurePassword,
                decoration: InputDecoration(
                  labelText: 'Password',
                  prefixIcon: const Icon(Icons.lock_outline),
                  suffixIcon: IconButton(
                    icon: Icon(_obscurePassword ? Icons.visibility : Icons.visibility_off),
                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                  ),
                ),
              ),
              const SizedBox(height: 22),

              SizedBox(
                width: double.infinity,
                height: 50,
                child: FilledButton(
                  onPressed: (_isLoading || !SupabaseConfig.isConfigured) ? null : _handleSubmit,
                  child: _isLoading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : Text(
                          _isRegisterMode ? 'Create Patient Account' : 'Sign In',
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                        ),
                ),
              ),
              const SizedBox(height: 14),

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
                        ? 'Already have an account? Sign In'
                        : 'New patient? Create an account',
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
