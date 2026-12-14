import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';
import '../utils/appointment_filters.dart';
import '../utils/email_validation.dart';
import '../utils/schedule_utils.dart';
import '../core/constants/specialties.dart';
import '../core/payments/bkash_payment_service.dart';
import '../core/supabase/supabase_config.dart';

class ActionResult {
  final bool success;
  final String? error;
  final String? message;
  final String? recordId;

  const ActionResult({
    required this.success,
    this.error,
    this.message,
    this.recordId,
  });
}

class AppState extends ChangeNotifier {
  static const List<String> _weekdaysOrdered = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  String _currentRole = 'patient';
  String _language = 'en';
  ThemeMode _themeMode = ThemeMode.light;
  late DateTime _demoClock;
  final DateTime Function() _nowProvider;
  Timer? _eligibilityTimer;

  // Auth & Sync state
  Session? _session;
  String? _authUserId;
  String? _authFullName;
  String? _authFullNameBn;
  String? _authEmail;
  String? _authAvatarUrl;
  int? _authAge;
  String _authAccountStatus = 'active';
  bool _isLoading = false;
  String? _errorMessage;

  RealtimeChannel? _syncChannel;
  StreamSubscription<AuthState>? _authSub;
  DateTime? _lastReminderCheckAt;
  int _eligibilityTickCount = 0;

  // Live Supabase collections
  List<Map<String, dynamic>> _specialties = [];
  List<Doctor> _doctors = [];
  List<DoctorApplicationItem> _doctorApplications = [];
  DoctorApplicationItem? _pendingInfoRequestApp;
  List<PatientProfile> _patients = [];
  List<Appointment> _appointments = [];
  final Map<String, List<DoctorScheduleDay>> _doctorSchedules = {};
  final Map<String, Map<String, Set<String>>> _remoteBookedSlots = {};
  List<BlackoutDate> _blackoutDates = [];
  List<Transaction> _transactions = [];
  List<NotificationItem> _notifications = [];
  List<ReviewItem> _reviews = [];
  List<DisputeItem> _disputes = [];
  List<AuditSession> _auditSessions = [];
  List<AuditLogItem> _auditLogs = [];
  List<MedicalRecordItem> _medicalRecords = [];
  List<CallScreenshotRecord> _callScreenshots = [];

  AppState({DateTime Function()? nowProvider})
    : _nowProvider = nowProvider ?? SupabaseConfig.clinicNow {
    final tomorrow = _nowProvider().add(const Duration(days: 1));
    _demoClock = DateTime.utc(
      tomorrow.year,
      tomorrow.month,
      tomorrow.day,
      10,
      0,
    );
    _initSupabase();
    if (SupabaseConfig.isConfigured && SupabaseConfig.isInitialized) {
      _eligibilityTimer = Timer.periodic(
        const Duration(seconds: 15),
        (_) {
          _eligibilityTickCount += 1;
          notifyListeners();
          if (_eligibilityTickCount % 4 == 0 && isAuthenticated) {
            unawaited(processUpcoming1hMeetingReminders());
          }
        },
      );
    }
  }

  void _initSupabase() {
    if (!SupabaseConfig.isConfigured) {
      _errorMessage = 'Supabase is not configured. Launch with --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...';
      return;
    }
    if (!SupabaseConfig.isInitialized) {
      return;
    }

    try {
      final client = SupabaseConfig.client;
      _session = client.auth.currentSession;
      _bootstrapSession(_session);

      _authSub = client.auth.onAuthStateChange.listen((data) {
        _session = data.session;
        _bootstrapSession(_session);
      });
    } catch (e) {
      _errorMessage = 'Supabase client unavailable: $e';
      debugPrint('[Supabase Mobile] Init error: $e');
    }
  }

  Future<void> _bootstrapSession(Session? activeSession) async {
    _unsubscribeRealtime();
    if (activeSession?.user == null) {
      _authUserId = null;
      _authFullName = null;
      _authFullNameBn = null;
      _authEmail = null;
      _authAvatarUrl = null;
      _authAge = null;
      _currentRole = 'patient';
      _clearPrivateData();
      await loadPublicDirectory();
      notifyListeners();
      return;
    }

    final loaded = await _loadAuthenticatedProfile(activeSession!.user.id);
    if (loaded) {
      await refreshAllData();
      _subscribeRealtime();
      unawaited(processUpcoming1hMeetingReminders());
    }
    notifyListeners();
  }

  Future<bool> _loadAuthenticatedProfile(String userId) async {
    try {
      final profile = await SupabaseConfig.client
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

      if (profile == null) {
        _errorMessage = 'No matching profile found in public.profiles.';
        return false;
      }

      _authUserId = profile['id']?.toString();
      _authFullName = profile['full_name']?.toString() ?? '';
      _authFullNameBn = profile['full_name_bn']?.toString() ?? _authFullName;
      _authEmail = profile['email']?.toString() ?? '';
      _authAvatarUrl = profile['avatar_url']?.toString();
      _authAge = (profile['age'] as num?)?.toInt();
      _currentRole = profile['role']?.toString() ?? 'patient';
      _authAccountStatus = profile['account_status']?.toString() ?? 'active';
      if (_authAccountStatus != 'active') {
        _authUserId = null;
        return false;
      }
      final prefLang = profile['preferred_language']?.toString();
      if (prefLang == 'en' || prefLang == 'bn') {
        _language = prefLang!;
      }
      _errorMessage = null;
      return true;
    } catch (e) {
      _errorMessage = 'Failed to load profile: $e';
      debugPrint('[Supabase Mobile] Profile fetch error: $e');
      return false;
    }
  }

  void _clearPrivateData() {
    _patients = [];
    _doctorApplications = [];
    _appointments = [];
    _transactions = [];
    _notifications = [];
    _disputes = [];
    _auditSessions = [];
    _auditLogs = [];
    _medicalRecords = [];
  }

  void _unsubscribeRealtime() {
    if (_syncChannel != null) {
      try {
        SupabaseConfig.client.removeChannel(_syncChannel!);
      } catch (_) {}
      _syncChannel = null;
    }
  }

  void _subscribeRealtime() {
    if (!SupabaseConfig.isConfigured || _authUserId == null) return;
    try {
      _syncChannel = SupabaseConfig.client
          .channel('mobile-live-$_authUserId')
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'appointments',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'doctor_schedules',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'blackout_dates',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'medical_records',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'payments_and_refunds',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'reviews',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'disputes',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'doctor_applications',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'notifications',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'patients',
            callback: (_) => syncPatientsFromSupabase(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'profiles',
            callback: (_) => refreshAllData(),
          )
          .onPostgresChanges(
            event: PostgresChangeEvent.all,
            schema: 'public',
            table: 'doctors',
            callback: (_) => refreshAllData(),
          )
          .subscribe();
    } catch (e) {
      debugPrint('[Supabase Mobile] Realtime notice: $e');
    }
  }

  @override
  void dispose() {
    _eligibilityTimer?.cancel();
    _unsubscribeRealtime();
    _authSub?.cancel();
    super.dispose();
  }

  // --- Getters ---
  bool get isSupabaseConfigured => SupabaseConfig.isConfigured;
  bool get isAuthenticated => _session != null && _authUserId != null;
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;
  String? get authUserId => _authUserId;
  String? get authEmail => _authEmail;
  String? get authFullName => _authFullName;
  String? get authAvatarUrl => _authAvatarUrl;
  int? get authAge => _authAge;
  String get authAccountStatus => _authAccountStatus;

  String get currentRole => _currentRole;
  String get language => _language;
  ThemeMode get themeMode => _themeMode;
  DateTime get demoClock => _demoClock;

  List<Map<String, dynamic>> get specialties => _specialties;
  List<Doctor> get doctors => _doctors;
  List<DoctorApplicationItem> get doctorApplications => _doctorApplications;
  DoctorApplicationItem? get pendingInfoRequestApp => _pendingInfoRequestApp;
  List<PatientProfile> get patients => _patients;
  List<Appointment> get appointments => _appointments;
  List<BlackoutDate> get blackoutDates => _blackoutDates;
  List<Transaction> get transactions => _transactions;
  List<NotificationItem> get notifications => _notifications;
  List<ReviewItem> get reviews => _reviews;
  List<DisputeItem> get disputes => _disputes;
  List<AuditSession> get auditSessions => _auditSessions;
  List<AuditLogItem> get auditLogs => _auditLogs;
  List<MedicalRecordItem> get medicalRecords => _medicalRecords;
  List<CallScreenshotRecord> get callScreenshots => _callScreenshots;

  PatientProfile get currentPatient {
    if (_authUserId != null) {
      for (final p in _patients) {
        if (p.userId == _authUserId) return p;
      }
    }
    if (_patients.isNotEmpty) return _patients.first;
    return PatientProfile(
      id: '',
      userId: _authUserId,
      name: _authFullName ?? 'Patient',
      nameBn: _authFullNameBn ?? 'রোগী',
      email: _authEmail ?? '',
      phone: '',
      age: 0,
      gender: 'other',
      bloodGroup: '',
      address: '',
      preferredLanguage: _language,
      emergencyContact: EmergencyContact(name: '', relationship: '', phone: ''),
      allergies: [],
      chronicConditions: [],
      joinedDate: '',
    );
  }

  Doctor get currentDoctor {
    if (_authUserId != null) {
      for (final d in _doctors) {
        if (d.userId == _authUserId) return d;
      }
    }
    if (_doctors.isNotEmpty) return _doctors.first;
    return Doctor(
      id: '',
      userId: _authUserId,
      name: _authFullName ?? 'Doctor',
      nameBn: _authFullNameBn ?? 'চিকিৎসক',
      degrees: '',
      specialty: '',
      specialtyBn: '',
      experienceYears: 0,
      affiliation: '',
      affiliationBn: '',
      rating: 5.0,
      reviewCount: 0,
      languages: const ['English', 'Bengali'],
      languagesBn: const ['ইংরেজি', 'বাংলা'],
      consultationFee: 0,
      nextAvailable: '',
      nextAvailableBn: '',
      gender: 'male',
      bmdcRegNumber: '',
      email: _authEmail ?? '',
      phone: '',
      about: '',
      aboutBn: '',
    );
  }

  int get unreadNotificationCount =>
      _notifications.where((n) => !n.read).length;

  // --- UI Settings ---
  void setRole(String role) {
    // Role is strictly governed by Supabase profiles.role when authenticated
    if (!isAuthenticated) {
      _currentRole = role;
      notifyListeners();
    }
  }

  void toggleLanguage() {
    _language = _language == 'en' ? 'bn' : 'en';
    notifyListeners();
  }

  void setLanguage(String lang) {
    _language = lang;
    notifyListeners();
  }

  void toggleTheme() {
    _themeMode = _themeMode == ThemeMode.light
        ? ThemeMode.dark
        : ThemeMode.light;
    notifyListeners();
  }

  void setDemoClock(DateTime time) {
    _demoClock = time;
    notifyListeners();
  }

  String t(String key) => key;

  DoctorApplicationItem _mapDoctorApplication(Map<String, dynamic> r) {
    String? fmt(dynamic raw) {
      final s = raw?.toString().replaceAll('T', ' ');
      if (s == null || s.isEmpty) return null;
      return s.length >= 16 ? s.substring(0, 16) : s;
    }

    final docsRaw = (r['documents'] as List?) ?? const [];
    final docs = docsRaw
        .whereType<Map>()
        .map(
          (m) => DoctorCredentialDocument.fromJson(
            Map<String, dynamic>.from(m),
          ),
        )
        .toList();

    return DoctorApplicationItem(
      id: r['id'].toString(),
      userId: r['user_id'].toString(),
      fullName: r['full_name']?.toString() ?? '',
      fullNameBn:
          r['full_name_bn']?.toString() ?? r['full_name']?.toString() ?? '',
      email: r['email']?.toString() ?? '',
      phone: r['phone']?.toString() ?? '',
      bmdcRegNumber: r['bmdc_reg_number']?.toString() ?? '',
      nidNumber: r['nid_number']?.toString(),
      degrees: r['degrees']?.toString() ?? 'MBBS',
      specialty: normalizeSpecialtyName(r['specialty']?.toString()),
      affiliation: r['affiliation']?.toString() ?? 'Independent Practice',
      gender: r['gender']?.toString() ?? 'male',
      consultationFee: (r['consultation_fee'] as num?)?.toInt() ?? 800,
      documents: docs,
      status: r['status']?.toString() ?? 'PENDING',
      rejectionReason: r['rejection_reason']?.toString(),
      infoRequestMessage: r['info_request_message']?.toString(),
      infoRequestedAt: fmt(r['info_requested_at']),
      applicantResponse: r['applicant_response']?.toString(),
      resubmittedAt: fmt(r['resubmitted_at']),
      adminNotes: r['admin_notes']?.toString(),
      reviewedAt: fmt(r['reviewed_at']),
      createdAt: fmt(r['created_at']) ?? '',
    );
  }

  // --- Auth Actions ---
  Future<ActionResult> signIn(String email, String password) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured. Pass --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...',
      );
    }
    final cleanEmail = normalizeEmail(email);
    final emailIssue = validateEmailAddress(cleanEmail, language: _language);
    if (emailIssue != null) {
      return ActionResult(success: false, error: emailIssue);
    }
    try {
      _isLoading = true;
      _errorMessage = null;
      notifyListeners();

      final res = await SupabaseConfig.client.auth.signInWithPassword(
        email: cleanEmail,
        password: password,
      );
      if (res.session == null || res.user == null) {
        _isLoading = false;
        notifyListeners();
        return const ActionResult(
          success: false,
          error: 'Invalid credentials.',
        );
      }
      _session = res.session;
      final loaded = await _loadAuthenticatedProfile(res.user!.id);
      if (!loaded) {
        String denialMessage = _errorMessage ?? 'Profile not found.';
        if (_authAccountStatus == 'suspended') {
          denialMessage =
              'Your account has been suspended by platform administration.';
        } else if (_authAccountStatus == 'inactive') {
          denialMessage =
              'Your account is currently inactive. Please contact platform administration.';
          try {
            final appRow = await SupabaseConfig.client
                .from('doctor_applications')
                .select('*')
                .eq('user_id', res.user!.id)
                .maybeSingle();
            if (appRow != null) {
              final mapped = _mapDoctorApplication(
                Map<String, dynamic>.from(appRow),
              );
              if (mapped.status == 'INFO_REQUESTED') {
                // Keep session alive ONLY for the inline resubmit form (authUserId stays null)
                _pendingInfoRequestApp = mapped;
                _isLoading = false;
                notifyListeners();
                return ActionResult(
                  success: false,
                  message: 'info_requested',
                  error: mapped.infoRequestMessage ??
                      'Admin requested additional details for your doctor application.',
                );
              } else if (mapped.status == 'PENDING') {
                denialMessage =
                    'Your doctor registration request is pending Admin approval. You can sign in once an administrator approves your credentials.';
              } else if (mapped.status == 'REJECTED') {
                denialMessage = (mapped.rejectionReason != null &&
                        mapped.rejectionReason!.isNotEmpty)
                    ? 'Your doctor registration request was declined: ${mapped.rejectionReason}'
                    : 'Your doctor registration request was declined by platform administration.';
              }
            }
          } catch (_) {}
        }
        try {
          await SupabaseConfig.client.auth.signOut();
        } catch (_) {}
        _session = null;
        _authUserId = null;
        _pendingInfoRequestApp = null;
        _isLoading = false;
        notifyListeners();
        return ActionResult(success: false, error: denialMessage);
      }
      _pendingInfoRequestApp = null;
      await refreshAllData();
      _subscribeRealtime();
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: true, message: _currentRole);
    } on AuthException catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(
        success: false,
        error: formatAuthErrorMessage(e.message, language: _language),
      );
    } catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: false, error: e.toString());
    }
  }

  bool get isAuthConfigured => SupabaseConfig.isConfigured;

  Future<ActionResult> signInWithGoogle() async {
    if (!isAuthConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase credentials are not configured. Launch the app with SUPABASE_URL and SUPABASE_ANON_KEY.',
      );
    }

    _isLoading = true;
    notifyListeners();

    try {
      final launched = await SupabaseConfig.client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: kIsWeb ? null : SupabaseConfig.oauthRedirectUri,
        authScreenLaunchMode: LaunchMode.externalApplication,
      );
      _isLoading = false;
      notifyListeners();
      if (!launched) {
        return const ActionResult(
          success: false,
          error: 'Could not launch Google sign-in browser window.',
        );
      }
      return const ActionResult(success: true, message: 'oauth_launched');
    } on AuthException catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(
        success: false,
        error: formatAuthErrorMessage(e.message, language: _language),
      );
    } catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> signUpPatient({
    required String email,
    required String password,
    required String fullName,
    String? phone,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    final cleanEmail = normalizeEmail(email);
    final emailIssue = validateEmailAddress(cleanEmail, language: _language);
    if (emailIssue != null) {
      return ActionResult(success: false, error: emailIssue);
    }
    try {
      _isLoading = true;
      notifyListeners();

      final res = await SupabaseConfig.client.auth.signUp(
        email: cleanEmail,
        password: password,
        data: {
          'full_name': fullName.trim(),
          if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
          'preferred_language': _language,
        },
      );

      if (res.user != null &&
          res.user!.identities != null &&
          res.user!.identities!.isEmpty) {
        _isLoading = false;
        notifyListeners();
        return const ActionResult(
          success: false,
          error:
              'An account with this email already exists. Please sign in to continue.',
        );
      }

      if (res.session != null && res.user != null) {
        _session = res.session;
        await _loadAuthenticatedProfile(res.user!.id);
        await refreshAllData();
        _subscribeRealtime();
        _isLoading = false;
        notifyListeners();
        return const ActionResult(success: true, message: 'authenticated');
      }

      _isLoading = false;
      notifyListeners();
      return const ActionResult(success: true, message: 'verify_email');
    } on AuthException catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(
        success: false,
        error: formatAuthErrorMessage(e.message, language: _language),
      );
    } catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> signUpDoctor({
    required String email,
    required String password,
    required String fullName,
    required String bmdcRegNumber,
    required String specialty,
    String? nidNumber,
    String? phone,
    String degrees = 'MBBS',
    String affiliation = 'Independent Practice',
    String gender = 'male',
    int consultationFee = 800,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    final cleanEmail = normalizeEmail(email);
    final emailIssue = validateEmailAddress(cleanEmail, language: _language);
    if (emailIssue != null) {
      return ActionResult(success: false, error: emailIssue);
    }
    try {
      _isLoading = true;
      notifyListeners();

      final res = await SupabaseConfig.client.auth.signUp(
        email: cleanEmail,
        password: password,
        data: {
          'full_name': fullName.trim(),
          if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
          'preferred_language': _language,
          'signup_intent': 'doctor',
        },
      );

      final user = res.user;
      if (user == null) {
        _isLoading = false;
        notifyListeners();
        return const ActionResult(
          success: false,
          error: 'Unable to create applicant account. Please try again.',
        );
      }

      if (user.identities != null && user.identities!.isEmpty) {
        _isLoading = false;
        notifyListeners();
        return const ActionResult(
          success: false,
          error:
              'An account with this email already exists. Please sign in or use a different email address.',
        );
      }

      var docsRequiredOnWeb = false;
      try {
        await SupabaseConfig.client.rpc(
          'submit_doctor_application',
          params: {
            'p_user_id': user.id,
            'p_email': cleanEmail,
            'p_full_name': fullName.trim(),
            'p_bmdc_reg_number': bmdcRegNumber.trim(),
            'p_specialty': specialty.trim(),
            'p_phone': (phone != null && phone.trim().isNotEmpty)
                ? phone.trim()
                : null,
            'p_degrees': degrees.trim().isEmpty ? 'MBBS' : degrees.trim(),
            'p_affiliation': affiliation.trim().isEmpty
                ? 'Independent Practice'
                : affiliation.trim(),
            'p_gender': gender == 'female' ? 'female' : 'male',
            'p_consultation_fee': consultationFee > 0 ? consultationFee : 800,
            'p_full_name_bn': fullName.trim(),
            'p_nid_number': (nidNumber != null && nidNumber.trim().isNotEmpty)
                ? nidNumber.trim()
                : null,
            'p_documents': const <Map<String, dynamic>>[],
          },
        );
      } on PostgrestException catch (e) {
        final msgLower = e.message.toLowerCase();
        if (msgLower.contains('documents are all required') ||
            msgLower.contains('bmdc registration certificate')) {
          docsRequiredOnWeb = true;
        } else {
          rethrow;
        }
      } finally {
        if (res.session != null) {
          try {
            await SupabaseConfig.client.auth.signOut();
          } catch (_) {}
          _session = null;
          _authUserId = null;
        }
      }

      _isLoading = false;
      notifyListeners();
      return ActionResult(
        success: true,
        message: docsRequiredOnWeb
            ? 'onboarding_docs_required'
            : 'pending_approval',
      );
    } on AuthException catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(
        success: false,
        error: formatAuthErrorMessage(e.message, language: _language),
      );
    } on PostgrestException catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      _isLoading = false;
      notifyListeners();
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> resubmitDoctorApplication({
    required String applicationId,
    required String applicantResponse,
    String? phone,
    String? bmdcRegNumber,
    String? nidNumber,
    String? degrees,
    String? specialty,
    String? affiliation,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'resubmit_doctor_application',
        params: {
          'p_application_id': applicationId,
          'p_applicant_response': applicantResponse.trim().isNotEmpty
              ? applicantResponse.trim()
              : null,
          'p_phone': phone?.trim(),
          'p_bmdc_reg_number':
              (bmdcRegNumber != null && bmdcRegNumber.trim().isNotEmpty)
                  ? bmdcRegNumber.trim()
                  : null,
          'p_nid_number': nidNumber?.trim(),
          'p_degrees': (degrees != null && degrees.trim().isNotEmpty)
              ? degrees.trim()
              : null,
          'p_specialty': (specialty != null && specialty.trim().isNotEmpty)
              ? specialty.trim()
              : null,
          'p_affiliation':
              (affiliation != null && affiliation.trim().isNotEmpty)
                  ? affiliation.trim()
                  : null,
          'p_documents': null,
        },
      );
      try {
        await SupabaseConfig.client.auth.signOut();
      } catch (_) {}
      _session = null;
      _authUserId = null;
      _pendingInfoRequestApp = null;
      notifyListeners();
      return const ActionResult(
        success: true,
        message: 'resubmitted',
      );
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<void> signOut() async {
    _unsubscribeRealtime();
    if (SupabaseConfig.isConfigured) {
      try {
        await SupabaseConfig.client.auth.signOut();
      } catch (e) {
        debugPrint('[Supabase Mobile] SignOut error: $e');
      }
    }
    _session = null;
    _authUserId = null;
    _authFullName = null;
    _authFullNameBn = null;
    _authEmail = null;
    _authAvatarUrl = null;
    _pendingInfoRequestApp = null;
    _currentRole = 'patient';
    _clearPrivateData();
    notifyListeners();
  }

  // --- Data Loaders ---
  Future<void> loadPublicDirectory() async {
    if (!SupabaseConfig.isConfigured) return;
    try {
      final client = SupabaseConfig.client;
      final specRows = await client
          .from('specialties')
          .select('*')
          .order('popular', ascending: false)
          .order('name', ascending: true);
      _specialties = resolveSpecialtyOptions(
        List<Map<String, dynamic>>.from(specRows as List),
      );

      final docRows = await client.rpc('get_public_doctors');
      _doctors = (docRows as List).map((row) {
        final r = Map<String, dynamic>.from(row as Map);
        return Doctor(
          id: r['id'].toString(),
          userId: r['user_id']?.toString(),
          customId: r['custom_id']?.toString(),
          avatarUrl: r['avatar_url']?.toString(),
          name: r['full_name']?.toString() ?? 'Doctor',
          nameBn:
              r['full_name_bn']?.toString() ??
              r['full_name']?.toString() ??
              'ডাক্তার',
          degrees: r['degrees']?.toString() ?? '',
          specialtyId: r['specialty_id']?.toString(),
          specialty: normalizeSpecialtyName(r['specialty']?.toString()),
          specialtyBn: normalizeSpecialtyNameBn(
            r['specialty']?.toString(),
            r['specialty_bn']?.toString(),
          ),
          experienceYears: (r['experience_years'] as num?)?.toInt() ?? 0,
          affiliation: r['affiliation']?.toString() ?? '',
          affiliationBn:
              r['affiliation_bn']?.toString() ??
              r['affiliation']?.toString() ??
              '',
          rating: (r['rating'] as num?)?.toDouble() ?? 5.0,
          reviewCount: (r['review_count'] as num?)?.toInt() ?? 0,
          languages:
              (r['languages'] as List?)?.map((e) => e.toString()).toList() ??
              const ['English', 'Bengali'],
          languagesBn:
              (r['languages_bn'] as List?)?.map((e) => e.toString()).toList() ??
              const ['ইংরেজি', 'বাংলা'],
          consultationFee: (r['consultation_fee'] as num?)?.toInt() ?? 800,
          currency: r['currency']?.toString() ?? '৳',
          nextAvailable: (r['is_online'] == true)
              ? 'Available (Next 7 Days)'
              : 'By Schedule',
          nextAvailableBn: (r['is_online'] == true)
              ? 'স্লট উপলব্ধ'
              : 'শিডিউল অনুযায়ী',
          isOnline: r['is_online'] == true,
          gender: r['gender']?.toString() ?? 'male',
          isVerified: r['is_verified'] == true,
          status: r['status']?.toString() ?? 'active',
          bmdcRegNumber: r['bmdc_reg_number']?.toString() ?? '',
          email: '',
          phone: '',
          about: r['about']?.toString() ?? '',
          aboutBn: r['about_bn']?.toString() ?? r['about']?.toString() ?? '',
        );
      }).toList();

      await _loadSchedulesAndBlackouts();
    } catch (e) {
      debugPrint('[Supabase Mobile] Public directory load error: $e');
    }
  }

  Future<void> _loadSchedulesAndBlackouts() async {
    final client = SupabaseConfig.client;
    final schedRows = await client.from('doctor_schedules').select('*');
    _doctorSchedules.clear();

    for (final raw in (schedRows as List)) {
      final row = Map<String, dynamic>.from(raw as Map);
      final docId = row['doctor_id'].toString();
      _doctorSchedules.putIfAbsent(
        docId,
        () => _weekdaysOrdered
            .map(
              (day) => DoctorScheduleDay(
                day: day,
                isAvailable: false,
                intervals: [],
              ),
            )
            .toList(),
      );

      final dayOfWeek = row['day_of_week'].toString();
      final intervalsRaw = (row['intervals'] as List?) ?? [];
      final intervals = intervalsRaw
          .whereType<Map>()
          .map((m) => TimeInterval.fromJson(Map<String, dynamic>.from(m)))
          .toList();

      final list = _doctorSchedules[docId]!;
      final idx = list.indexWhere((d) => d.day == dayOfWeek);
      final mapped = DoctorScheduleDay(
        day: dayOfWeek,
        isAvailable: row['is_available'] == true,
        intervals: intervals,
        slotDurationMinutes:
            (row['slot_duration_minutes'] as num?)?.toInt() ?? 20,
      );
      if (idx >= 0) {
        list[idx] = mapped;
      } else {
        list.add(mapped);
      }
    }

    final blkRows = await client
        .from('blackout_dates')
        .select('*')
        .order('date');
    _blackoutDates = (blkRows as List).map((raw) {
      final row = Map<String, dynamic>.from(raw as Map);
      return BlackoutDate(
        id: row['id'].toString(),
        doctorId: row['doctor_id'].toString(),
        date: row['date'].toString(),
        reason: row['reason']?.toString() ?? '',
        reasonBn: row['reason_bn']?.toString(),
      );
    }).toList();
  }

  Future<void> refreshAllData() async {
    if (!SupabaseConfig.isConfigured) return;
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final client = SupabaseConfig.client;

      // 1. Specialties
      final specRows = await client
          .from('specialties')
          .select('*')
          .order('popular', ascending: false)
          .order('name', ascending: true);
      _specialties = resolveSpecialtyOptions(
        List<Map<String, dynamic>>.from(specRows as List),
      );

      // 2. Doctors (authenticated sees profiles join via RLS)
      if (isAuthenticated) {
        final docRows = await client
            .from('doctors')
            .select(
              '*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age)',
            )
            .order('rating', ascending: false);
        _doctors = (docRows as List).map((raw) {
          final r = Map<String, dynamic>.from(raw as Map);
          final prof = r['profiles'] is Map
              ? Map<String, dynamic>.from(r['profiles'] as Map)
              : null;
          return Doctor(
            id: r['id'].toString(),
            userId: r['user_id']?.toString(),
            customId: r['custom_id']?.toString(),
            avatarUrl: prof?['avatar_url']?.toString(),
            name: prof?['full_name']?.toString() ?? 'Doctor',
            nameBn:
                prof?['full_name_bn']?.toString() ??
                prof?['full_name']?.toString() ??
                'ডাক্তার',
            degrees: r['degrees']?.toString() ?? '',
            specialtyId: r['specialty_id']?.toString(),
            specialty: normalizeSpecialtyName(r['specialty']?.toString()),
            specialtyBn: normalizeSpecialtyNameBn(
              r['specialty']?.toString(),
              r['specialty_bn']?.toString(),
            ),
            experienceYears: (r['experience_years'] as num?)?.toInt() ?? 0,
            affiliation: r['affiliation']?.toString() ?? '',
            affiliationBn:
                r['affiliation_bn']?.toString() ??
                r['affiliation']?.toString() ??
                '',
            rating: (r['rating'] as num?)?.toDouble() ?? 5.0,
            reviewCount: (r['review_count'] as num?)?.toInt() ?? 0,
            languages:
                (r['languages'] as List?)?.map((e) => e.toString()).toList() ??
                const ['English', 'Bengali'],
            languagesBn:
                (r['languages_bn'] as List?)
                    ?.map((e) => e.toString())
                    .toList() ??
                const ['ইংরেজি', 'বাংলা'],
            consultationFee: (r['consultation_fee'] as num?)?.toInt() ?? 800,
            currency: r['currency']?.toString() ?? '৳',
            nextAvailable: (r['is_online'] == true)
                ? 'Available (Next 7 Days)'
                : 'By Schedule',
            nextAvailableBn: (r['is_online'] == true)
                ? 'স্লট উপলব্ধ'
                : 'শিডিউল অনুযায়ী',
            isOnline: r['is_online'] == true,
            gender: r['gender']?.toString() ?? 'male',
            isVerified: r['is_verified'] == true,
            status: r['status']?.toString() ?? 'active',
            bmdcRegNumber: r['bmdc_reg_number']?.toString() ?? '',
            email: prof?['email']?.toString() ?? '',
            phone: prof?['phone']?.toString() ?? '',
            about: r['about']?.toString() ?? '',
            aboutBn: r['about_bn']?.toString() ?? r['about']?.toString() ?? '',
            age: (prof?['age'] as num?)?.toInt(),
          );
        }).toList();
      } else {
        await loadPublicDirectory();
      }

      // 3. Schedules & Blackout dates
      await _loadSchedulesAndBlackouts();

      // 4. Reviews
      final revRows = await client
          .from('reviews')
          .select(
            '*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))',
          )
          .order('created_at', ascending: false);
      _reviews = (revRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        final apt = r['appointments'] as Map?;
        final pat = r['patients'] as Map?;
        final patProf = pat?['profiles'] as Map?;
        final doc = r['doctors'] as Map?;
        final docProf = doc?['profiles'] as Map?;
        return ReviewItem(
          id: r['id'].toString(),
          customId: r['custom_id']?.toString(),
          appointmentId: r['appointment_id'].toString(),
          appointmentCustomId: apt?['custom_id']?.toString(),
          patientId: r['patient_id'].toString(),
          patientName: patProf?['full_name']?.toString() ?? 'Verified Patient',
          doctorId: r['doctor_id'].toString(),
          doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
          rating: (r['rating'] as num?)?.toDouble() ?? 5.0,
          comment: r['comment']?.toString() ?? '',
          commentBn: r['comment_bn']?.toString(),
          date: (r['created_at']?.toString() ?? '')
              .padRight(10)
              .substring(0, 10),
          status: r['status']?.toString() ?? 'visible',
          response: r['doctor_response']?.toString(),
        );
      }).toList();

      if (!isAuthenticated) {
        _isLoading = false;
        notifyListeners();
        return;
      }

      // 5. Patients (RLS scoped)
      final patRows = await client
          .from('patients')
          .select(
            '*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age, account_status, preferred_language, created_at)',
          )
          .order('created_at', ascending: false);
      _patients = (patRows as List)
          .map((raw) => _parsePatientRow(Map<String, dynamic>.from(raw as Map)))
          .toList();

      // 6. Reconcile past-due appointments (COMPLETED / NO_SHOW) before fetching
      try {
        await client.rpc('reconcile_past_appointments');
      } catch (_) {
        // Safe before Migration 23 is applied
      }

      // 6b. Appointments (RLS scoped, preserves real UUID in id!)
      final aptRows = await client
          .from('appointments')
          .select(
            '*, patients(id, custom_id, profiles(full_name, full_name_bn, phone)), doctors(id, custom_id, specialty, specialty_bn, profiles(full_name, full_name_bn))',
          )
          .order('appointment_date', ascending: false);
      _appointments = (aptRows as List).map((raw) {
        final row = Map<String, dynamic>.from(raw as Map);
        final pat = row['patients'] as Map?;
        final patProf = pat?['profiles'] as Map?;
        final doc = row['doctors'] as Map?;
        final docProf = doc?['profiles'] as Map?;
        final rx = row['prescription'] is Map
            ? DigitalPrescription.fromJson(
                Map<String, dynamic>.from(row['prescription'] as Map),
              )
            : null;
        return Appointment(
          id: row['id'].toString(),
          customId: row['custom_id']?.toString(),
          patientId: row['patient_id'].toString(),
          patientCustomId: pat?['custom_id']?.toString(),
          patientName: patProf?['full_name']?.toString() ?? 'Patient',
          patientNameBn:
              patProf?['full_name_bn']?.toString() ??
              patProf?['full_name']?.toString() ??
              'রোগী',
          patientPhone: patProf?['phone']?.toString() ?? '',
          doctorId: row['doctor_id'].toString(),
          doctorCustomId: doc?['custom_id']?.toString(),
          doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
          doctorNameBn:
              docProf?['full_name_bn']?.toString() ??
              docProf?['full_name']?.toString() ??
              'ডাক্তার',
          doctorSpecialty: normalizeSpecialtyName(doc?['specialty']?.toString()),
          doctorSpecialtyBn: normalizeSpecialtyNameBn(
            doc?['specialty']?.toString(),
            doc?['specialty_bn']?.toString(),
          ),
          date: row['appointment_date']?.toString() ?? '',
          time: (row['start_time']?.toString() ?? '10:00')
              .padRight(5)
              .substring(0, 5),
          durationMinutes: (row['duration_minutes'] as num?)?.toInt() ?? 20,
          consultationFee: (row['consultation_fee'] as num?)?.toInt() ?? 0,
          doctorShare: (row['doctor_share'] as num?)?.toInt() ?? 0,
          platformFee: (row['platform_fee'] as num?)?.toInt() ?? 0,
          reschedulingFee: (row['rescheduling_fee'] as num?)?.toInt() ?? 0,
          status: row['status']?.toString() ?? 'UPCOMING',
          paymentStatus: row['payment_status']?.toString() ?? 'PENDING',
          reasonForVisit: row['reason_for_visit']?.toString() ?? '',
          symptoms:
              (row['symptoms'] as List?)?.map((e) => e.toString()).toList() ??
              [],
          notes: row['clinical_notes']?.toString(),
          prescription: rx,
          meetingRoomId: row['meeting_room_id']?.toString() ?? '',
          doctorInCall: row['doctor_in_call'] == true,
          patientInCall: row['patient_in_call'] == true,
          doctorEverJoined: row['doctor_ever_joined'] == true,
          patientEverJoined: row['patient_ever_joined'] == true,
          callClosed: row['call_closed'] == true,
          callLastHeartbeatAt: row['call_last_heartbeat_at'] != null
              ? DateTime.tryParse(
                  row['call_last_heartbeat_at'].toString(),
                )?.toUtc()
              : null,
          callStartedAt: row['call_started_at'] != null
              ? DateTime.tryParse(
                  row['call_started_at'].toString(),
                )?.toUtc()
              : null,
          isDelayed: row['is_delayed'] == true,
          delayMinutes: (row['delay_minutes'] as num?)?.toInt() ?? 0,
          delayReason: row['delay_reason']?.toString(),
          cancellationReason: row['cancellation_reason']?.toString(),
          cancelledAt: row['cancelled_at']?.toString(),
          createdAt: (row['created_at']?.toString() ?? '')
              .replaceAll('T', ' ')
              .padRight(16)
              .substring(0, 16),
        );
      }).toList();

      // 7. Payments & Refunds
      final txnRows = await client
          .from('payments_and_refunds')
          .select(
            '*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))',
          )
          .order('created_at', ascending: false);
      _transactions = (txnRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        final apt = r['appointments'] as Map?;
        final pat = r['patients'] as Map?;
        final patProf = pat?['profiles'] as Map?;
        final doc = r['doctors'] as Map?;
        final docProf = doc?['profiles'] as Map?;
        return Transaction(
          id: r['id'].toString(),
          customId: r['custom_id']?.toString(),
          appointmentId: r['appointment_id'].toString(),
          appointmentCustomId: apt?['custom_id']?.toString(),
          patientId: r['patient_id'].toString(),
          patientName: patProf?['full_name']?.toString() ?? 'Patient',
          doctorId: r['doctor_id'].toString(),
          doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
          totalAmount: (r['amount'] as num?)?.toInt() ?? 0,
          doctorShare: (r['doctor_share'] as num?)?.toInt() ?? 0,
          platformFee: (r['platform_fee'] as num?)?.toInt() ?? 0,
          paymentMethod: r['payment_method']?.toString() ?? 'bKash',
          status: r['status']?.toString() ?? 'PENDING',
          date: (r['created_at']?.toString() ?? '')
              .replaceAll('T', ' ')
              .padRight(16)
              .substring(0, 16),
          refundReason: r['refund_reason']?.toString(),
        );
      }).toList();

      // 8. Notifications
      final notifRows = await client
          .from('notifications')
          .select('*')
          .eq('recipient_id', _authUserId!)
          .order('created_at', ascending: false);
      _notifications = (notifRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        return NotificationItem(
          id: r['id'].toString(),
          recipientRole: r['recipient_role']?.toString() ?? _currentRole,
          recipientId: r['recipient_id'].toString(),
          title: r['title']?.toString() ?? '',
          titleBn: r['title_bn']?.toString() ?? '',
          message: r['message']?.toString() ?? '',
          messageBn: r['message_bn']?.toString() ?? '',
          timestamp: (r['created_at']?.toString() ?? '')
              .replaceAll('T', ' ')
              .padRight(16)
              .substring(0, 16),
          read: r['read'] == true,
          category: r['category']?.toString() ?? 'system',
          link: r['link']?.toString(),
        );
      }).toList();

      // 9. Disputes
      final dispRows = await client
          .from('disputes')
          .select(
            '*, appointments(custom_id), patients(profiles(full_name)), doctors(profiles(full_name))',
          )
          .order('created_at', ascending: false);
      _disputes = (dispRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        final apt = r['appointments'] as Map?;
        final pat = r['patients'] as Map?;
        final patProf = pat?['profiles'] as Map?;
        final doc = r['doctors'] as Map?;
        final docProf = doc?['profiles'] as Map?;
        return DisputeItem(
          id: r['id'].toString(),
          customId: r['custom_id']?.toString(),
          appointmentId: r['appointment_id'].toString(),
          appointmentCustomId: apt?['custom_id']?.toString(),
          patientId: r['patient_id'].toString(),
          patientName: patProf?['full_name']?.toString() ?? 'Patient',
          doctorId: r['doctor_id'].toString(),
          doctorName: docProf?['full_name']?.toString() ?? 'Doctor',
          reason: r['reason']?.toString() ?? '',
          status: r['status']?.toString() ?? 'OPEN',
          createdAt: (r['created_at']?.toString() ?? '')
              .replaceAll('T', ' ')
              .padRight(16)
              .substring(0, 16),
          resolutionNotes: r['resolution_notes']?.toString(),
          refundGranted: r['refund_granted'] == true,
        );
      }).toList();

      // 10. Audit Sessions
      final sesRows = await client
          .from('audit_sessions')
          .select('*, appointments(custom_id)')
          .order('created_at', ascending: false);
      _auditSessions = (sesRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        final apt = r['appointments'] as Map?;
        return AuditSession(
          id: r['id'].toString(),
          customId: r['custom_id']?.toString(),
          appointmentId: r['appointment_id'].toString(),
          appointmentCustomId: apt?['custom_id']?.toString(),
          doctorName: r['doctor_name']?.toString() ?? '',
          patientName: r['patient_name']?.toString() ?? '',
          startTime: r['start_time']?.toString() ?? '',
          durationMinutes: (r['duration_minutes'] as num?)?.toInt() ?? 20,
          status: r['status']?.toString() ?? 'PENDING',
          verifiedStatus: r['verified_status']?.toString() ?? 'VERIFIED',
          encryption: r['encryption']?.toString() ?? 'E2EE (Simulated)',
        );
      }).toList();

      // 11. Medical Records (Admins explicitly blocked by RLS)
      if (_currentRole != 'admin') {
        final recRows = await client
            .from('medical_records')
            .select('*, appointments(custom_id)')
            .order('record_date', ascending: false);
        _medicalRecords = (recRows as List).map((raw) {
          final r = Map<String, dynamic>.from(raw as Map);
          final apt = r['appointments'] as Map?;
          final interp = r['interpretation'] is Map
              ? Map<String, dynamic>.from(r['interpretation'] as Map)
              : null;
          return MedicalRecordItem(
            id: r['id'].toString(),
            customId: r['custom_id']?.toString(),
            patientId: r['patient_id'].toString(),
            doctorId: r['doctor_id']?.toString(),
            appointmentId: r['appointment_id']?.toString(),
            appointmentCustomId: apt?['custom_id']?.toString(),
            title: r['title']?.toString() ?? '',
            titleBn: r['title_bn']?.toString() ?? r['title']?.toString() ?? '',
            type: r['type']?.toString() ?? 'Prescription',
            doctorName: r['doctor_name']?.toString() ?? 'MeetDoc Clinician',
            date: r['record_date']?.toString() ?? '',
            fileName: r['file_name']?.toString() ?? '',
            fileSize: r['file_size']?.toString() ?? '—',
            fileUrl: r['file_url']?.toString(),
            interpretation: interp != null
                ? RecordInterpretation(
                    summary: interp['summary']?.toString() ?? '',
                    summaryBn:
                        interp['summaryBn']?.toString() ??
                        interp['summary']?.toString() ??
                        '',
                    findings:
                        (interp['findings'] as List?)
                            ?.map((e) => e.toString())
                            .toList() ??
                        [],
                    findingsBn:
                        (interp['findingsBn'] as List?)
                            ?.map((e) => e.toString())
                            .toList() ??
                        (interp['findings'] as List?)
                            ?.map((e) => e.toString())
                            .toList() ??
                        [],
                    medicines: ((interp['medicines'] as List?) ?? [])
                        .whereType<Map>()
                        .map(
                          (m) => m.map(
                            (k, v) =>
                                MapEntry(k.toString(), v?.toString() ?? ''),
                          ),
                        )
                        .toList(),
                  )
                : null,
          );
        }).toList();
      } else {
        _medicalRecords = [];
      }

      // 12. Audit Logs & Doctor Applications (Admin only)
      if (_currentRole == 'admin') {
        final logRows = await client
            .from('audit_logs')
            .select('*')
            .order('created_at', ascending: false)
            .limit(100);
        _auditLogs = (logRows as List).map((raw) {
          final r = Map<String, dynamic>.from(raw as Map);
          return AuditLogItem(
            id: r['id'].toString(),
            customId: r['custom_id']?.toString(),
            action: r['action']?.toString() ?? '',
            actorName: r['actor_name']?.toString() ?? '',
            actorRole: r['actor_role']?.toString() ?? '',
            target: r['target']?.toString() ?? '',
            status: r['status']?.toString() ?? 'SUCCESS',
            timestamp: (r['created_at']?.toString() ?? '')
                .replaceAll('T', ' ')
                .padRight(16)
                .substring(0, 16),
          );
        }).toList();

        try {
          final appRows = await client
              .from('doctor_applications')
              .select('*')
              .order('created_at', ascending: false);
          _doctorApplications = (appRows as List)
              .map(
                (raw) => _mapDoctorApplication(
                  Map<String, dynamic>.from(raw as Map),
                ),
              )
              .toList();
        } catch (e) {
          debugPrint('[Supabase Mobile] doctor_applications load notice: $e');
          _doctorApplications = [];
        }

        try {
          final csRows = await client
              .from('call_screenshots')
              .select('*')
              .gt('expires_at', DateTime.now().toUtc().toIso8601String())
              .order('captured_at', ascending: false)
              .limit(300);
          _callScreenshots = (csRows as List)
              .map(
                (raw) => CallScreenshotRecord.fromJson(
                  Map<String, dynamic>.from(raw as Map),
                ),
              )
              .toList();
        } catch (e) {
          debugPrint('[Supabase Mobile] call_screenshots load notice: $e');
          _callScreenshots = [];
        }
      } else {
        _auditLogs = [];
        _doctorApplications = [];
        _callScreenshots = [];
      }
    } catch (e) {
      _errorMessage = 'Supabase sync failed: $e';
      debugPrint('[Supabase Mobile] Refresh error: $e');
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }

  PatientProfile _parsePatientRow(Map<String, dynamic> r) {
    final prof = r['profiles'] is Map
        ? Map<String, dynamic>.from(r['profiles'] as Map)
        : null;
    final ec = r['emergency_contact'] is Map
        ? Map<String, dynamic>.from(r['emergency_contact'] as Map)
        : <String, dynamic>{};
    return PatientProfile(
      id: r['id'].toString(),
      userId: r['user_id']?.toString(),
      customId: r['custom_id']?.toString(),
      avatarUrl: prof?['avatar_url']?.toString(),
      name: prof?['full_name']?.toString() ??
          r['patient_name']?.toString() ??
          'Patient',
      nameBn:
          prof?['full_name_bn']?.toString() ??
          prof?['full_name']?.toString() ??
          r['patient_name']?.toString() ??
          'রোগী',
      email: prof?['email']?.toString() ?? '',
      phone: prof?['phone']?.toString() ?? '',
      age: ((r['age'] as num?)?.toInt() ?? 0) > 0
          ? (r['age'] as num).toInt()
          : ((prof?['age'] as num?)?.toInt() ?? 0),
      gender: r['gender']?.toString() ?? 'other',
      bloodGroup: r['blood_group']?.toString() ?? '',
      address: r['address']?.toString() ?? '',
      preferredLanguage: prof?['preferred_language']?.toString() ?? 'en',
      emergencyContact: EmergencyContact(
        name: ec['name']?.toString() ?? '',
        relationship: ec['relationship']?.toString() ?? '',
        phone: ec['phone']?.toString() ?? '',
      ),
      allergies:
          (r['allergies'] as List?)?.map((e) => e.toString()).toList() ?? [],
      chronicConditions:
          (r['chronic_conditions'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          [],
      status: prof?['account_status']?.toString() ?? 'active',
      joinedDate:
          (prof?['created_at']?.toString() ??
                  r['created_at']?.toString() ??
                  '')
              .padRight(10)
              .substring(0, 10),
    );
  }

  /// Silently fetches latest patient rows (including allergies & chronic
  /// conditions) from Supabase without toggling full-screen loading spinners.
  Future<void> syncPatientsFromSupabase() async {
    if (!SupabaseConfig.isConfigured ||
        !SupabaseConfig.isInitialized ||
        !isAuthenticated) {
      return;
    }
    try {
      final patRows = await SupabaseConfig.client
          .from('patients')
          .select(
            '*, profiles(id, full_name, full_name_bn, email, phone, avatar_url, age, account_status, preferred_language, created_at)',
          )
          .order('created_at', ascending: false);
      _patients = (patRows as List)
          .map((raw) => _parsePatientRow(Map<String, dynamic>.from(raw as Map)))
          .toList();
      notifyListeners();
    } catch (e) {
      debugPrint('[Supabase Mobile] Patient sync notice: $e');
    }
  }

  // --- Availability Helpers (Privacy-Safe RPC) ---
  List<DoctorScheduleDay> getScheduleForDoctor(String doctorId) {
    return _doctorSchedules[doctorId] ??
        _weekdaysOrdered
            .map(
              (day) => DoctorScheduleDay(
                day: day,
                isAvailable: false,
                intervals: [],
              ),
            )
            .toList();
  }

  bool isDateBlackedOut(String doctorId, String date) {
    return _blackoutDates.any((b) => b.doctorId == doctorId && b.date == date);
  }

  Future<void> fetchDoctorBookedSlots(String doctorId) async {
    if (!SupabaseConfig.isConfigured || doctorId.isEmpty) return;
    try {
      final rows = await SupabaseConfig.client.rpc(
        'get_doctor_booked_slots',
        params: {
          'p_doctor_id': doctorId,
          'p_start_date': SupabaseConfig.clinicDateIso(0),
          'p_end_date': SupabaseConfig.clinicDateIso(7),
        },
      );
      final byDate = <String, Set<String>>{};
      for (final raw in (rows as List)) {
        final r = Map<String, dynamic>.from(raw as Map);
        final d = r['appointment_date']?.toString() ?? '';
        final t = (r['start_time']?.toString() ?? '')
            .padRight(5)
            .substring(0, 5);
        if (d.isNotEmpty && t.isNotEmpty) {
          byDate.putIfAbsent(d, () => <String>{}).add(t);
        }
      }
      _remoteBookedSlots[doctorId] = byDate;
      notifyListeners();
    } catch (e) {
      debugPrint('[Supabase Mobile] Booked slots fetch error: $e');
    }
  }

  List<String> getAvailableSlots(String doctorId, String date) {
    if (isDateBlackedOut(doctorId, date)) return [];
    final parsedDate = DateTime.tryParse(date);
    if (parsedDate == null) return [];

    final dayName = _weekdaysOrdered[parsedDate.weekday - 1];
    final schedules = getScheduleForDoctor(doctorId);
    final daySched = schedules.firstWhere(
      (s) => s.day == dayName,
      orElse: () =>
          DoctorScheduleDay(day: dayName, isAvailable: false, intervals: []),
    );

    if (!daySched.isAvailable || daySched.intervals.isEmpty) return [];

    final booked = <String>{
      ...(_remoteBookedSlots[doctorId]?[date] ?? const <String>{}),
      ..._appointments
          .where(
            (a) =>
                a.doctorId == doctorId &&
                a.date == date &&
                a.status != 'CANCELLED',
          )
          .map((a) => a.time),
    };

    final allSlots = generateSlotsForIntervals(daySched.intervals);
    return allSlots.where((slot) => !booked.contains(slot)).toList();
  }

  // --- 1. Atomic Book Appointment (Exact SQL Signature + Honest PENDING Payment) ---
  Future<ActionResult> bookAppointment({
    required Doctor doctor,
    required String date,
    required String time,
    required String paymentMethod,
    required String reasonForVisit,
    List<String> symptoms = const [],
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      final res = await SupabaseConfig.client.rpc(
        'book_appointment_slot',
        params: {
          'p_doctor_id': doctor.id,
          'p_date': date,
          'p_start_time': time.length == 5 ? '$time:00' : time,
          'p_reason': reasonForVisit.isNotEmpty
              ? reasonForVisit
              : 'Telemedicine health consultation',
          'p_symptoms': symptoms,
          'p_payment_method': paymentMethod,
          'p_payment_reference':
              null, // Honest PENDING status until real gateway settles
        },
      );
      await fetchDoctorBookedSlots(doctor.id);
      await refreshAllData();
      final map = res is Map
          ? Map<String, dynamic>.from(res)
          : <String, dynamic>{};
      final appointmentId = map['appointment_id']?.toString();
      final customId = map['custom_id']?.toString();

      if (paymentMethod == 'bKash' &&
          appointmentId != null &&
          appointmentId.isNotEmpty &&
          SupabaseConfig.isPaymentGatewayConfigured) {
        final bkashRes = await BkashPaymentService.startCheckout(
          appointmentId: appointmentId,
          customId: customId,
          amount: doctor.consultationFee,
          payerReference: currentPatient.phone,
        );
        if (bkashRes.launched) {
          return ActionResult(
            success: true,
            recordId: customId ?? appointmentId,
            message:
                'Complete your ৳${doctor.consultationFee} bKash payment in the browser. Your appointment will update to PAID automatically.',
          );
        }
        if (bkashRes.gatewayConfigured && bkashRes.error != null) {
          return ActionResult(
            success: true,
            recordId: customId ?? appointmentId,
            message:
                'Slot reserved (PENDING). bKash checkout could not launch: ${bkashRes.error}',
          );
        }
      }

      return ActionResult(
        success: true,
        recordId: customId ?? appointmentId,
        message: map['payment_status'] == 'PAID'
            ? 'Appointment confirmed.'
            : 'Slot reserved in Supabase with payment status PENDING until bKash credentials are configured.',
      );
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 2. Atomic Reschedule Appointment ---
  Future<ActionResult> rescheduleAppointment({
    required String appointmentId,
    required String newDate,
    required String newTime,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'reschedule_appointment',
        params: {
          'p_appointment_id': appointmentId,
          'p_new_date': newDate,
          'p_new_start_time': newTime.length == 5 ? '$newTime:00' : newTime,
        },
      );
      await refreshAllData();

      String? notice;
      if (SupabaseConfig.isPaymentGatewayConfigured) {
        final matching = _appointments.where((a) => a.id == appointmentId);
        final apt = matching.isNotEmpty ? matching.first : null;
        final checkout = await BkashPaymentService.startCheckout(
          appointmentId: appointmentId,
          customId: apt?.customId,
          amount: 300,
          payerReference: currentPatient.phone,
          paymentPurpose: 'RESCHEDULING_FEE',
        );
        if (checkout.launched) {
          notice =
              'Rescheduled to $newDate at $newTime. Complete the ৳300 rescheduling fee in bKash.';
        } else if (checkout.error != null) {
          notice =
              'Rescheduled to $newDate at $newTime (৳300 fee pending — ${checkout.error}).';
        }
      }

      return ActionResult(success: true, message: notice);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 3. Atomic Patient Cancellation ---
  Future<ActionResult> cancelAppointment(
    String appointmentId,
    String reason, [
    bool? isOver24h,
  ]) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      final res = await SupabaseConfig.client.rpc(
        'cancel_appointment_patient',
        params: {'p_appointment_id': appointmentId, 'p_reason': reason},
      );
      await refreshAllData();
      final map = res is Map
          ? Map<String, dynamic>.from(res)
          : <String, dynamic>{};
      return ActionResult(
        success: true,
        message: map['refund_type']?.toString(),
      );
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 4. Doctor Delay Push ---
  Future<ActionResult> doctorDelayAppointments({
    required List<String> appointmentIds,
    required int delayMinutes,
    required String reason,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'doctor_delay_appointments',
        params: {
          'p_appointment_ids': appointmentIds,
          'p_delay_minutes': delayMinutes,
          'p_reason': reason,
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  /// Transitions an active appointment to IN_PROGRESS on the server before entry.
  /// Doctor can enter only once the scheduled appointment start time has arrived
  /// and while the call has not been closed after both participants exited.
  Future<ActionResult> startConsultation(
    Appointment appointment, {
    bool forceImmediate = false,
  }) async {
    if (appointment.callClosed) {
      return const ActionResult(
        success: false,
        error: 'Video call ended after both participants exited and cannot be re-entered.',
      );
    }
    if (!canDoctorJoinCall(appointment)) {
      return ActionResult(
        success: false,
        error: 'Consultation can only be started once the appointment time (${appointment.time}) arrives.',
      );
    }
    if (appointment.status == 'IN_PROGRESS') {
      return const ActionResult(success: true);
    }
    if (appointment.status != 'UPCOMING' &&
        appointment.status != 'RESCHEDULED') {
      return ActionResult(
        success: false,
        error: 'Cannot start consultation for status ${appointment.status}.',
      );
    }
    return updateAppointmentStatus(appointment.id, 'IN_PROGRESS');
  }

  Future<ActionResult> enterConsultationCall(
    String appointmentId,
    String role,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(success: true);
    }
    try {
      await SupabaseConfig.client.rpc(
        'enter_consultation_call',
        params: {'p_appointment_id': appointmentId, 'p_role': role},
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<void> heartbeatConsultationCall(
    String appointmentId,
    String role,
  ) async {
    if (!SupabaseConfig.isConfigured) return;
    try {
      await SupabaseConfig.client.rpc(
        'heartbeat_consultation_call',
        params: {'p_appointment_id': appointmentId, 'p_role': role},
      );
    } catch (_) {
      // Best-effort heartbeat; server reconciler treats missing heartbeats after 3m as ended.
    }
  }

  Future<ActionResult> leaveConsultationCall(
    String appointmentId,
    String role,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(success: true);
    }
    try {
      await SupabaseConfig.client.rpc(
        'leave_consultation_call',
        params: {'p_appointment_id': appointmentId, 'p_role': role},
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> uploadCallScreenshot({
    required Appointment appointment,
    required String capturedByRole,
    required bool doctorPresent,
    required bool patientPresent,
    required int elapsedSeconds,
    required String captureSource,
    required Uint8List jpgBytes,
  }) async {
    if (!SupabaseConfig.isConfigured || _authUserId == null) {
      return const ActionResult(success: false, error: 'Supabase auth required.');
    }
    String? storagePath;
    try {
      final dateIso = SupabaseConfig.clinicDateIso();
      final rand = Random().nextInt(999999).toString().padLeft(6, '0');
      storagePath =
          '${appointment.meetingRoomId}/$dateIso/${DateTime.now().millisecondsSinceEpoch}_${capturedByRole}_$rand.jpg';

      await SupabaseConfig.client.storage
          .from('call_screenshots')
          .uploadBinary(
            storagePath,
            jpgBytes,
            fileOptions: const FileOptions(
              contentType: 'image/jpeg',
              upsert: false,
            ),
          );

      final presentText = describePresentParticipants(
        doctorPresent: doctorPresent,
        patientPresent: patientPresent,
        doctorName: appointment.doctorName,
        patientName: appointment.patientName,
      );

      await SupabaseConfig.client.from('call_screenshots').insert({
        'appointment_id': appointment.id,
        'meeting_room_id': appointment.meetingRoomId,
        'appointment_custom_id': appointment.customId,
        'doctor_name': appointment.doctorName,
        'patient_name': appointment.patientName,
        'captured_by_role': capturedByRole,
        'captured_by_user_id': _authUserId,
        'present_participants': presentText,
        'doctor_present': doctorPresent,
        'patient_present': patientPresent,
        'elapsed_seconds': elapsedSeconds < 0 ? 0 : elapsedSeconds,
        'storage_path': storagePath,
        'capture_source': captureSource,
        'captured_date': dateIso,
      });

      return const ActionResult(success: true);
    } catch (e) {
      if (storagePath != null) {
        await SupabaseConfig.client.storage
            .from('call_screenshots')
            .remove([storagePath])
            .catchError((_) => <FileObject>[]);
      }
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<String?> createCallScreenshotSignedUrl(String storagePath) async {
    if (!SupabaseConfig.isConfigured || storagePath.isEmpty) return null;
    try {
      return await SupabaseConfig.client.storage
          .from('call_screenshots')
          .createSignedUrl(storagePath, 300);
    } catch (_) {
      return null;
    }
  }

  Future<int> purgeExpiredCallScreenshots() async {
    if (!SupabaseConfig.isConfigured || _currentRole != 'admin') return 0;
    try {
      final res = await SupabaseConfig.client.functions.invoke(
        'purge-expired-call-screenshots',
      );
      final data = res.data;
      if (data is Map && data['deleted'] is num) {
        final count = (data['deleted'] as num).toInt();
        if (count > 0) await refreshAllData();
        return count;
      }
    } catch (_) {
      // Fallback to RPC + Storage remove
    }
    try {
      final expired = await SupabaseConfig.client.rpc(
        'list_expired_call_screenshots',
        params: {'p_limit': 200},
      );
      if (expired is! List || expired.isEmpty) return 0;
      final rows = expired
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      final paths = rows
          .map((r) => r['storage_path']?.toString() ?? '')
          .where((p) => p.isNotEmpty)
          .toList();
      if (paths.isNotEmpty) {
        await SupabaseConfig.client.storage
            .from('call_screenshots')
            .remove(paths);
      }
      final ids = rows.map((r) => r['id'].toString()).toList();
      final deleted = await SupabaseConfig.client.rpc(
        'delete_expired_call_screenshot_rows',
        params: {'p_ids': ids},
      );
      await refreshAllData();
      return (deleted as num?)?.toInt() ?? rows.length;
    } catch (_) {
      return 0;
    }
  }

  // --- 4b. Update Appointment Status ---
  Future<ActionResult> updateAppointmentStatus(
    String appointmentId,
    String status,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'update_appointment_status',
        params: {'p_appointment_id': appointmentId, 'p_status': status},
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 5. Complete Consultation (FIXED exact SQL parameter signature!) ---
  Future<ActionResult> completeConsultation({
    required String appointmentId,
    required String notes,
    required DigitalPrescription prescription,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'complete_consultation',
        params: {
          'p_appointment_id': appointmentId,
          'p_clinical_notes': notes,
          'p_prescription': prescription.toJson(),
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 5b. Medical Records & Private Storage (`medical_vault`) ---
  Future<ActionResult> uploadMedicalRecord({
    required String title,
    required String type,
    required String fileName,
    Uint8List? fileBytes,
    String mimeType = 'application/pdf',
  }) async {
    if (!SupabaseConfig.isConfigured ||
        _authUserId == null ||
        currentPatient.id.isEmpty) {
      return const ActionResult(
        success: false,
        error: 'Authenticated patient profile required.',
      );
    }
    String? storagePath;
    try {
      if (fileBytes != null && fileBytes.isNotEmpty) {
        final clean = fileName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
        storagePath =
            '$_authUserId/${DateTime.now().millisecondsSinceEpoch}_$clean';
        await SupabaseConfig.client.storage
            .from('medical_vault')
            .uploadBinary(
              storagePath,
              fileBytes,
              fileOptions: FileOptions(contentType: mimeType, upsert: false),
            );
      }

      final fileSize = fileBytes != null
          ? '${(fileBytes.length / 1024).round()} KB'
          : 'Metadata';

      // FIXED: Exact columns matching 01_schema.sql public.medical_records
      await SupabaseConfig.client.from('medical_records').insert({
        'patient_id': currentPatient.id,
        'title': title.trim(),
        'title_bn': title.trim(),
        'type': type,
        'doctor_name': 'Uploaded by Patient',
        'file_name': fileName,
        'file_size': fileSize,
        'file_url': storagePath,
        'interpretation': {
          'summary':
              'Patient clinical document archived in private Supabase vault.',
          'summaryBn': 'রোগীর স্বাস্থ্য নথি সুরক্ষিত ভল্টে সংরক্ষিত।',
          'findings': ['Protected by Supabase RLS'],
          'findingsBn': ['সুপাবেজ আরএলএস দ্বারা সুরক্ষিত'],
          'medicines': [],
        },
      });

      await refreshAllData();
      return const ActionResult(success: true);
    } catch (e) {
      if (storagePath != null) {
        await SupabaseConfig.client.storage
            .from('medical_vault')
            .remove([storagePath])
            .catchError((_) => <FileObject>[]);
      }
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<String?> createMedicalRecordSignedUrl(String storagePath) async {
    if (!SupabaseConfig.isConfigured || storagePath.isEmpty) return null;
    return SupabaseConfig.client.storage
        .from('medical_vault')
        .createSignedUrl(storagePath, 300);
  }

  // --- 6. Schedule & Blackout Management ---
  Future<ActionResult> updateDoctorSchedule(
    String doctorId,
    List<DoctorScheduleDay> schedule,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      final rows = schedule
          .map(
            (d) => {
              'doctor_id': doctorId,
              'day_of_week': d.day,
              'is_available': d.isAvailable,
              'slot_duration_minutes': 20,
              'intervals': d.isAvailable
                  ? d.intervals.map((i) => i.toJson()).toList()
                  : [],
            },
          )
          .toList();

      await SupabaseConfig.client
          .from('doctor_schedules')
          .upsert(rows, onConflict: 'doctor_id,day_of_week');
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> addBlackoutDate(
    String doctorId,
    String date,
    String reason,
    String? reasonBn,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.from('blackout_dates').insert({
        'doctor_id': doctorId,
        'date': date,
        'reason': reason,
        'reason_bn': reasonBn ?? reason,
      });
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> removeBlackoutDate(String id) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.from('blackout_dates').delete().eq('id', id);
      await refreshAllData();
      return const ActionResult(success: true);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 7. Profile Updates ---
  Future<ActionResult> updatePatientProfile({
    String? phone,
    String? address,
    String? bloodGroup,
    int? age,
    List<String>? allergies,
    List<String>? chronicConditions,
  }) async {
    if (!SupabaseConfig.isConfigured ||
        _authUserId == null ||
        currentPatient.id.isEmpty) {
      return const ActionResult(
        success: false,
        error: 'Authenticated patient profile required.',
      );
    }
    try {
      final patUpdate = <String, dynamic>{};
      if (address != null) patUpdate['address'] = address;
      if (bloodGroup != null && bloodGroup.isNotEmpty) {
        patUpdate['blood_group'] = bloodGroup;
      }
      if (age != null) patUpdate['age'] = age;
      if (allergies != null) patUpdate['allergies'] = allergies;
      if (chronicConditions != null) {
        patUpdate['chronic_conditions'] = chronicConditions;
      }
      if (patUpdate.isNotEmpty) {
        await SupabaseConfig.client
            .from('patients')
            .update(patUpdate)
            .eq('id', currentPatient.id);
      }
      final profileUpdate = <String, dynamic>{};
      if (phone != null) profileUpdate['phone'] = phone;
      if (age != null && age > 0) profileUpdate['age'] = age;
      if (profileUpdate.isNotEmpty) {
        await SupabaseConfig.client
            .from('profiles')
            .update(profileUpdate)
            .eq('id', _authUserId!);
      }
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  // --- 8. Admin & Doctor Controls ---
  Future<ActionResult> toggleDoctorVerification(String doctorId) async {
    final doc = _doctors.where((d) => d.id == doctorId).firstOrNull;
    if (doc == null) {
      return const ActionResult(success: false, error: 'Doctor not found.');
    }
    try {
      await SupabaseConfig.client
          .from('doctors')
          .update({'is_verified': !doc.isVerified})
          .eq('id', doctorId);
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    }
  }

  Future<ActionResult> toggleDoctorStatus(String doctorId) async {
    final doc = _doctors.where((d) => d.id == doctorId).firstOrNull;
    if (doc == null) {
      return const ActionResult(success: false, error: 'Doctor not found.');
    }
    final nextStatus = doc.status == 'active' ? 'inactive' : 'active';
    try {
      await SupabaseConfig.client
          .from('doctors')
          .update({'status': nextStatus})
          .eq('id', doctorId);
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    }
  }

  // FIXED: Exact SQL parameter names matching 02_functions.sql / 06_integration_fixes.sql
  Future<ActionResult> addDoctor(
    Doctor doctor, {
    required String password,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'admin_create_doctor',
        params: {
          'p_email': doctor.email.trim(),
          'p_password': password,
          'p_full_name': doctor.name.trim(),
          'p_full_name_bn': doctor.nameBn.trim(),
          'p_bmdc_reg_number': doctor.bmdcRegNumber.trim(),
          'p_degrees': doctor.degrees.trim(),
          'p_specialty': doctor.specialty,
          'p_consultation_fee': doctor.consultationFee,
          'p_affiliation': doctor.affiliation.trim(),
          'p_gender': doctor.gender,
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> approveDoctorApplication(
    String applicationId, {
    int? consultationFee,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'admin_approve_doctor_application',
        params: {
          'p_application_id': applicationId,
          'p_consultation_fee':
              (consultationFee != null && consultationFee > 0)
                  ? consultationFee
                  : null,
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> rejectDoctorApplication(
    String applicationId, {
    String? reason,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'admin_reject_doctor_application',
        params: {
          'p_application_id': applicationId,
          'p_reason':
              (reason != null && reason.trim().isNotEmpty) ? reason.trim() : null,
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> requestMoreInfoDoctorApplication(
    String applicationId,
    String message,
  ) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    if (message.trim().isEmpty) {
      return const ActionResult(
        success: false,
        error: 'Please enter the details needed from the doctor.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'admin_request_more_info',
        params: {
          'p_application_id': applicationId,
          'p_message': message.trim(),
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> updateDoctorApplication({
    required String applicationId,
    String? fullName,
    String? phone,
    String? bmdcRegNumber,
    String? nidNumber,
    String? degrees,
    String? specialty,
    String? affiliation,
    int? consultationFee,
    String? adminNotes,
  }) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      await SupabaseConfig.client.rpc(
        'admin_update_doctor_application',
        params: {
          'p_application_id': applicationId,
          'p_full_name': fullName?.trim(),
          'p_phone': phone?.trim(),
          'p_bmdc_reg_number': bmdcRegNumber?.trim(),
          'p_nid_number': nidNumber?.trim(),
          'p_degrees': degrees?.trim(),
          'p_specialty': specialty?.trim(),
          'p_affiliation': affiliation?.trim(),
          'p_consultation_fee': consultationFee,
          'p_admin_notes': adminNotes?.trim(),
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<String?> getDoctorCredentialUrl(String storagePath) async {
    if (!SupabaseConfig.isConfigured || storagePath.isEmpty) return null;
    try {
      return await SupabaseConfig.client.storage
          .from('doctor_credentials')
          .createSignedUrl(storagePath, 300);
    } catch (e) {
      debugPrint('[Supabase Mobile] Credential signed URL error: $e');
      return null;
    }
  }

  Future<ActionResult> updateDoctor(Doctor doctor) async {
    if (!SupabaseConfig.isConfigured) {
      return const ActionResult(
        success: false,
        error: 'Supabase is not configured.',
      );
    }
    try {
      final update = <String, dynamic>{
        'degrees': doctor.degrees,
        'specialty': doctor.specialty,
        'affiliation': doctor.affiliation,
        'about': doctor.about,
        'about_bn': doctor.aboutBn,
        'is_online': doctor.isOnline,
      };
      if (_currentRole == 'admin') {
        update['consultation_fee'] = doctor.consultationFee;
        update['bmdc_reg_number'] = doctor.bmdcRegNumber;
      }
      await SupabaseConfig.client
          .from('doctors')
          .update(update)
          .eq('id', doctor.id);
      if (doctor.userId != null && doctor.userId!.isNotEmpty) {
        await SupabaseConfig.client
            .from('profiles')
            .update({'full_name': doctor.name, 'phone': doctor.phone})
            .eq('id', doctor.userId!);
      }
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> togglePatientStatus(String patientId) async {
    final pat = _patients.where((p) => p.id == patientId).firstOrNull;
    if (pat == null || pat.userId == null) {
      return const ActionResult(success: false, error: 'Patient not found.');
    }
    final nextStatus = pat.status == 'active' ? 'suspended' : 'active';
    try {
      await SupabaseConfig.client
          .from('profiles')
          .update({'account_status': nextStatus})
          .eq('id', pat.userId!);
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    }
  }

  Future<ActionResult> authorizeRefund(
    String transactionId,
    String reason,
  ) async {
    try {
      await SupabaseConfig.client.rpc(
        'admin_process_refund',
        params: {'p_transaction_id': transactionId, 'p_refund_reason': reason},
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<ActionResult> moderateReview(String reviewId, String status) async {
    try {
      await SupabaseConfig.client
          .from('reviews')
          .update({'status': status})
          .eq('id', reviewId);
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    }
  }

  Future<ActionResult> resolveDispute(
    String disputeId,
    String notes,
    bool grantRefund,
  ) async {
    try {
      await SupabaseConfig.client.rpc(
        'admin_resolve_dispute',
        params: {
          'p_dispute_id': disputeId,
          'p_notes': notes,
          'p_grant_refund': grantRefund,
        },
      );
      await refreshAllData();
      return const ActionResult(success: true);
    } on PostgrestException catch (e) {
      return ActionResult(success: false, error: e.message);
    } catch (e) {
      return ActionResult(success: false, error: e.toString());
    }
  }

  Future<void> syncNotificationsFromSupabase() async {
    if (!SupabaseConfig.isConfigured ||
        !SupabaseConfig.isInitialized ||
        _authUserId == null) {
      return;
    }
    try {
      final notifRows = await SupabaseConfig.client
          .from('notifications')
          .select('*')
          .eq('recipient_id', _authUserId!)
          .order('created_at', ascending: false);
      _notifications = (notifRows as List).map((raw) {
        final r = Map<String, dynamic>.from(raw as Map);
        return NotificationItem(
          id: r['id'].toString(),
          recipientRole: r['recipient_role']?.toString() ?? _currentRole,
          recipientId: r['recipient_id'].toString(),
          title: r['title']?.toString() ?? '',
          titleBn: r['title_bn']?.toString() ?? '',
          message: r['message']?.toString() ?? '',
          messageBn: r['message_bn']?.toString() ?? '',
          timestamp: (r['created_at']?.toString() ?? '')
              .replaceAll('T', ' ')
              .padRight(16)
              .substring(0, 16),
          read: r['read'] == true,
          category: r['category']?.toString() ?? 'system',
          link: r['link']?.toString(),
        );
      }).toList();
      notifyListeners();
    } catch (e) {
      debugPrint('[Supabase Mobile] Notification sync notice: $e');
    }
  }

  /// Checks for upcoming paid meetings within 1 hour and creates shared
  /// in-app dashboard/mobile notifications in Supabase (no external emails).
  Future<void> processUpcoming1hMeetingReminders({bool force = false}) async {
    if (!SupabaseConfig.isConfigured ||
        !SupabaseConfig.isInitialized ||
        !isAuthenticated ||
        _session == null) {
      return;
    }
    final now = DateTime.now();
    if (!force &&
        _lastReminderCheckAt != null &&
        now.difference(_lastReminderCheckAt!).inSeconds < 30) {
      return;
    }
    _lastReminderCheckAt = now;

    try {
      await SupabaseConfig.client.rpc(
        'process_upcoming_1h_meeting_reminders',
      );
      await syncNotificationsFromSupabase();
    } catch (e) {
      debugPrint('[Supabase Mobile] 1h reminder check notice: $e');
    }
  }

  Future<void> markNotificationRead(String id) async {
    if (!SupabaseConfig.isConfigured) return;
    await SupabaseConfig.client
        .from('notifications')
        .update({'read': true})
        .eq('id', id);
    final idx = _notifications.indexWhere((n) => n.id == id);
    if (idx != -1) {
      _notifications[idx].read = true;
      notifyListeners();
    }
  }

  Future<void> markAllNotificationsRead() async {
    if (!SupabaseConfig.isConfigured || _authUserId == null) return;
    await SupabaseConfig.client
        .from('notifications')
        .update({'read': true})
        .eq('recipient_id', _authUserId!)
        .eq('read', false);
    for (final n in _notifications) {
      n.read = true;
    }
    notifyListeners();
  }

  /// Canonical current Asia/Dhaka clinic time (overridable in tests via nowProvider).
  DateTime get clinicNow => _nowProvider();

  /// Patient call eligibility using canonical Asia/Dhaka clinic time.
  bool canJoinCall(Appointment appointment) =>
      canPatientJoinCallAt(appointment, _nowProvider());

  /// Returns true when the patient's join window has expired.
  bool isJoinWindowExpired(Appointment appointment) =>
      isPatientJoinWindowExpired(appointment, _nowProvider());

  /// Doctor call eligibility using canonical Asia/Dhaka clinic time.
  bool canDoctorJoinCall(Appointment appointment) =>
      canDoctorJoinCallAt(appointment, _nowProvider());
}
