import 'package:flutter/material.dart';

import '../../../state/app_state.dart';
import '../../patient/screens/patient_notifications_screen.dart';

/// Doctor-facing notifications inbox backed by the shared Supabase
/// `public.notifications` feed (`recipient_role == 'doctor'`).
class DoctorNotificationsScreen extends StatelessWidget {
  final AppState state;

  const DoctorNotificationsScreen({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    return PatientNotificationsScreen(
      state: state,
      recipientRole: 'doctor',
    );
  }
}
