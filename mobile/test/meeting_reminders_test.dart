import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meetdoc_mobile/features/doctor/screens/doctor_notifications_screen.dart';
import 'package:meetdoc_mobile/features/patient/screens/patient_notifications_screen.dart';
import 'package:meetdoc_mobile/models/models.dart';
import 'package:meetdoc_mobile/state/app_state.dart';

class _NotificationsTestState extends AppState {
  final List<NotificationItem> _items = [
    NotificationItem(
      id: 'notif-pat-1h',
      recipientRole: 'patient',
      recipientId: 'pat-user-1',
      title: 'Meeting in 1 hour (APT-9901)',
      titleBn: '১ ঘণ্টার মধ্যে পরামর্শ (APT-9901)',
      message:
          'Reminder: Your video consultation with Dr. Rahim Ahmed (General Medicine) starts within 1 hour.',
      messageBn:
          'অনুস্মারক: ডা. রফিকুল ইসলামের সাথে আপনার ভিডিও পরামর্শ ১ ঘণ্টার মধ্যে শুরু হবে।',
      timestamp: '2026-12-12 22:00',
      read: false,
      category: 'reminder',
      link: '/patient/appointments',
    ),
    NotificationItem(
      id: 'notif-doc-1h',
      recipientRole: 'doctor',
      recipientId: 'doc-user-1',
      title: 'Consultation in 1 hour (APT-9901)',
      titleBn: '১ ঘণ্টার মধ্যে রোগীর পরামর্শ (APT-9901)',
      message:
          'Reminder: Video consultation with Najmus Patient starts within 1 hour.',
      messageBn:
          'অনুস্মারক: রোগী নাজমুস এর সাথে আপনার পরামর্শ ১ ঘণ্টার মধ্যে শুরু হবে।',
      timestamp: '2026-12-12 22:00',
      read: false,
      category: 'reminder',
      link: '/doctor/appointments',
    ),
  ];

  @override
  List<NotificationItem> get notifications => _items;

  @override
  Future<void> markAllNotificationsRead() async {
    for (final n in _items) {
      n.read = true;
    }
    notifyListeners();
  }
}

void main() {
  testWidgets(
    'PatientNotificationsScreen and DoctorNotificationsScreen show shared 1-hour reminder notifications',
    (WidgetTester tester) async {
      final state = _NotificationsTestState();

      await tester.pumpWidget(
        MaterialApp(home: PatientNotificationsScreen(state: state)),
      );
      expect(find.text('Meeting in 1 hour (APT-9901)'), findsOneWidget);
      expect(find.textContaining('Dr. Rahim Ahmed'), findsOneWidget);
      expect(find.byIcon(Icons.alarm_rounded), findsOneWidget);

      await tester.pumpWidget(
        MaterialApp(home: DoctorNotificationsScreen(state: state)),
      );
      expect(find.text('Consultation in 1 hour (APT-9901)'), findsOneWidget);
      expect(find.textContaining('Najmus Patient'), findsOneWidget);
      expect(find.byIcon(Icons.alarm_rounded), findsOneWidget);
    },
  );
}
