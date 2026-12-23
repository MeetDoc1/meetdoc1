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

  testWidgets(
    'Doctor registration fields keep prefix icons clear of editable text without overlap',
    (WidgetTester tester) async {
      final state = _OAuthTestAppState();

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      await tester.tap(find.text('New here? Create account'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Doctor'));
      await tester.pumpAndSettle();

      final bmdcField = find.widgetWithText(TextField, 'BMDC License ID (e.g. A-58210)');
      expect(bmdcField, findsOneWidget);

      await tester.ensureVisible(bmdcField);
      await tester.pumpAndSettle();

      final bmdcIcon = find.descendant(
        of: bmdcField,
        matching: find.byIcon(Icons.verified_user_outlined),
      );
      final bmdcEditable = find.descendant(
        of: bmdcField,
        matching: find.byType(EditableText),
      );

      expect(bmdcIcon, findsOneWidget);
      expect(bmdcEditable, findsOneWidget);

      final iconRect = tester.getRect(bmdcIcon);
      final editableRect = tester.getRect(bmdcEditable);

      expect(iconRect.right, lessThanOrEqualTo(editableRect.left));
    },
  );

  testWidgets(
    'Doctor registration specialty dropdown displays all 20 scrollable specialties',
    (WidgetTester tester) async {
      final state = _OAuthTestAppState();

      await tester.pumpWidget(
        AppStateProvider(
          notifier: state,
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      await tester.tap(find.text('New here? Create account'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Doctor'));
      await tester.pumpAndSettle();

      final pickerField = find.byKey(const Key('doctor_specialty_picker'));
      expect(pickerField, findsOneWidget);

      await tester.ensureVisible(pickerField);
      await tester.pumpAndSettle();

      await tester.tap(pickerField);
      await tester.pumpAndSettle();

      expect(find.text('Select Medical Specialty (20)'), findsOneWidget);
      expect(
        find.text('Showing 20 of 20 specialties (scroll to view all)'),
        findsOneWidget,
      );

      final listFinder = find.byType(ListView);
      expect(listFinder, findsOneWidget);
      final listView = tester.widget<ListView>(listFinder);
      expect(listView.childrenDelegate.estimatedChildCount, 39); // 20 items + 19 dividers

      final radiologyItem = find.text('Radiology');
      await tester.scrollUntilVisible(
        radiologyItem,
        240,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.pumpAndSettle();
      expect(radiologyItem, findsOneWidget);

      await tester.tap(radiologyItem);
      await tester.pumpAndSettle();

      expect(find.text('Radiology'), findsOneWidget);
    },
  );
}
