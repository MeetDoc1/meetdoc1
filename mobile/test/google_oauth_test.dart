import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/auth/login_screen.dart';
import 'package:meetdoc_mobile/features/patient/patient_shell.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';
import 'package:meetdoc_mobile/state/app_state_provider.dart';

class _OAuthTestAppState extends AppState {
  _OAuthTestAppState({
    this.authConfigured = true,
    this.oauthResult = const ActionResult(
      success: true,
      message: 'oauth_launched',
    ),
  });

  final bool authConfigured;
  ActionResult oauthResult;
  int googleSignInCallCount = 0;
  bool _authenticated = false;
  String _role = 'patient';

  @override
  bool get isAuthConfigured => authConfigured;

  @override
  bool get isAuthenticated => _authenticated;

  @override
  String get currentRole => _role;

  @override
  PatientProfile get currentPatient => PatientProfile(
    id: 'pat-oauth-1',
    name: 'OAuth Patient',
    nameBn: 'ওঅথ রোগী',
    phone: '01700000000',
    email: 'oauth@example.com',
    age: 29,
    gender: 'Male',
    bloodGroup: 'A+',
    address: 'Dhaka',
    emergencyContact: EmergencyContact(
      name: 'Emergency Contact',
      relationship: 'Sibling',
      phone: '01711111111',
    ),
    allergies: const [],
    chronicConditions: const [],
    joinedDate: '2026-01-01',
    status: 'active',
  );

  @override
  Future<ActionResult> signInWithGoogle() async {
    googleSignInCallCount += 1;
    return oauthResult;
  }

  void simulateOAuthSession({String role = 'patient'}) {
    _authenticated = true;
    _role = role;
    notifyListeners();
  }
}

void main() {
  testWidgets(
    'LoginScreen displays Continue with Google and triggers signInWithGoogle',
    (WidgetTester tester) async {
      final state = _OAuthTestAppState();

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      final googleText = find.text('Continue with Google');
      expect(googleText, findsOneWidget);

      await tester.tap(googleText);
      await tester.pumpAndSettle();

      expect(state.googleSignInCallCount, 1);
      expect(
        find.text('Complete Google sign-in in the browser window to continue.'),
        findsOneWidget,
      );
    },
  );

  testWidgets('LoginScreen shows error message when Google OAuth fails', (
    WidgetTester tester,
  ) async {
    final state = _OAuthTestAppState(
      oauthResult: const ActionResult(
        success: false,
        error: 'Google OAuth cancelled by user.',
      ),
    );

    await tester.pumpWidget(
      AppStateProvider(
        notifier: state,
        child: const MaterialApp(home: LoginScreen()),
      ),
    );

    await tester.tap(find.text('Continue with Google'));
    await tester.pumpAndSettle();

    expect(state.googleSignInCallCount, 1);
    expect(find.text('Google OAuth cancelled by user.'), findsOneWidget);
  });

  testWidgets(
    'LoginScreen disables Continue with Google when Supabase is unconfigured',
    (WidgetTester tester) async {
      final state = _OAuthTestAppState(authConfigured: false);

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      await tester.tap(find.text('Continue with Google'));
      await tester.pump();

      expect(state.googleSignInCallCount, 0);
    },
  );

  testWidgets(
    'LoginScreen navigates to PatientShell when OAuth updates auth state',
    (WidgetTester tester) async {
      final state = _OAuthTestAppState();

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      expect(find.byType(LoginScreen), findsOneWidget);

      state.simulateOAuthSession(role: 'patient');
      await tester.pumpAndSettle();

      expect(find.byType(LoginScreen), findsNothing);
      expect(find.byType(PatientShell), findsOneWidget);
    },
  );
}
