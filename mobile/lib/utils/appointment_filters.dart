import '../core/constants/specialties.dart';
import '../models/appointment.dart';

/// Appointment statuses considered active/upcoming for patients and doctors.
const Set<String> activeAppointmentStatuses = {
  'UPCOMING',
  'RESCHEDULED',
  'IN_PROGRESS',
};

/// Returns true when [status] represents an active/upcoming consultation.
bool isActiveAppointmentStatus(String status) =>
    activeAppointmentStatuses.contains(status);

/// Returns true when an appointment can be selected for schedule delay push.
bool isDelayEligibleStatus(String status) =>
    status == 'UPCOMING' || status == 'RESCHEDULED';

const Duration staleCallHeartbeatTimeout = Duration(minutes: 3);

/// Reconciles stale appointment statuses against clinic time (Asia/Dhaka):
/// - Past `IN_PROGRESS` meetings where nobody is actively in the call, `callClosed`
///   is true, or the last active heartbeat is older than 3 minutes resolve to
///   `COMPLETED` (or `NO_SHOW` if nobody ever joined).
/// - Past `UPCOMING` / `RESCHEDULED` / `PENDING` appointments resolve to `NO_SHOW`.
String effectiveAppointmentStatus(
  Appointment appointment, [
  DateTime? clinicNowUtc,
]) {
  if (appointment.status == 'COMPLETED' ||
      appointment.status == 'CANCELLED' ||
      appointment.status == 'NO_SHOW') {
    return appointment.status;
  }
  if (clinicNowUtc == null) return appointment.status;
  final startUtc = parseClinicDateTimeUtc(appointment.date, appointment.time);
  if (startUtc == null) return appointment.status;
  final duration = appointment.durationMinutes > 0
      ? appointment.durationMinutes
      : 20;
  final endUtc = startUtc.add(Duration(minutes: duration));

  // Stale IN_PROGRESS calls (even before slot end) must not appear live when heartbeat stopped
  if (appointment.status == 'IN_PROGRESS') {
    if (appointment.callClosed) return 'COMPLETED';
    final heartbeatUtc = appointment.callLastHeartbeatAt?.toUtc();
    if (heartbeatUtc != null) {
      final heartbeatClinicClock = heartbeatUtc.add(const Duration(hours: 6));
      if (clinicNowUtc.difference(heartbeatClinicClock) >
          staleCallHeartbeatTimeout) {
        if (clinicNowUtc.isAfter(endUtc)) {
          return (!appointment.doctorEverJoined &&
                  !appointment.patientEverJoined)
              ? 'NO_SHOW'
              : 'COMPLETED';
        }
        return appointment.rescheduledFromId != null
            ? 'RESCHEDULED'
            : 'UPCOMING';
      }
    }
  }

  if (!clinicNowUtc.isAfter(endUtc)) return appointment.status;

  if (appointment.status == 'IN_PROGRESS') {
    if (appointment.callClosed ||
        (!appointment.doctorInCall && !appointment.patientInCall)) {
      return 'COMPLETED';
    }
    return 'IN_PROGRESS';
  }
  final clinicToday =
      '${clinicNowUtc.year.toString().padLeft(4, '0')}-${clinicNowUtc.month.toString().padLeft(2, '0')}-${clinicNowUtc.day.toString().padLeft(2, '0')}';
  if (appointment.isDelayed &&
      appointment.date.compareTo(clinicToday) >= 0 &&
      !appointment.delayOverflow) {
    return appointment.status;
  }
  return 'NO_SHOW';
}

int _compareClinicDateTime(Appointment a, Appointment b) {
  final dtA = parseClinicDateTimeUtc(a.date, a.time);
  final dtB = parseClinicDateTimeUtc(b.date, b.time);
  if (dtA != null && dtB != null) {
    return dtA.compareTo(dtB);
  }
  return '${a.date}T${a.time}'.compareTo('${b.date}T${b.time}');
}

/// Orders active/upcoming consultations with the soonest scheduled meeting at the top (ascending).
/// Dart's `List.sort` is stable, so ties on date & time preserve their original order.
int compareUpcomingAppointments(Appointment a, Appointment b) =>
    _compareClinicDateTime(a, b);

/// Orders historical consultations with the most recent first (descending).
int compareRecentAppointments(Appointment a, Appointment b) =>
    _compareClinicDateTime(b, a);

/// Filters active/upcoming appointments for [patientId], sorted most-upcoming first.
List<Appointment> filterPatientUpcomingAppointments(
  Iterable<Appointment> appointments,
  String patientId, {
  DateTime? clinicNowUtc,
}) {
  final list = appointments
      .where(
        (a) =>
            a.patientId == patientId &&
            isActiveAppointmentStatus(
              effectiveAppointmentStatus(a, clinicNowUtc),
            ),
      )
      .toList();
  list.sort(compareUpcomingAppointments);
  return list;
}

/// Filters appointments for [doctorId] by [statusFilter] ('ALL' or exact status),
/// placing live/soonest upcoming appointments at the top.
List<Appointment> filterDoctorAppointments(
  Iterable<Appointment> appointments,
  String doctorId, {
  String statusFilter = 'ALL',
  DateTime? clinicNowUtc,
}) {
  final list = appointments.where((a) {
    if (a.doctorId != doctorId) return false;
    if (statusFilter == 'ALL') return true;
    return effectiveAppointmentStatus(a, clinicNowUtc) == statusFilter;
  }).toList();
  list.sort((a, b) {
    final effA = effectiveAppointmentStatus(a, clinicNowUtc);
    final effB = effectiveAppointmentStatus(b, clinicNowUtc);
    final activeA = isActiveAppointmentStatus(effA);
    final activeB = isActiveAppointmentStatus(effB);
    if (activeA != activeB) return activeA ? -1 : 1;
    return activeA
        ? compareUpcomingAppointments(a, b)
        : compareRecentAppointments(a, b);
  });
  return list;
}

/// Filters active/upcoming appointments for [doctorId], sorted most-upcoming first.
List<Appointment> filterDoctorUpcomingAppointments(
  Iterable<Appointment> appointments,
  String doctorId, {
  DateTime? clinicNowUtc,
}) {
  final list = appointments
      .where(
        (a) =>
            a.doctorId == doctorId &&
            isActiveAppointmentStatus(
              effectiveAppointmentStatus(a, clinicNowUtc),
            ),
      )
      .toList();
  list.sort(compareUpcomingAppointments);
  return list;
}

/// Filters appointments for Admin oversight by [statusFilter], [specialtyFilter], and search [query].
List<Appointment> filterAdminAppointments(
  Iterable<Appointment> appointments, {
  String statusFilter = 'ALL',
  String specialtyFilter = 'all',
  String query = '',
  DateTime? clinicNowUtc,
}) {
  final normalizedQuery = query.trim().toLowerCase();
  return appointments.where((a) {
    if (statusFilter != 'ALL' &&
        effectiveAppointmentStatus(a, clinicNowUtc) != statusFilter) {
      return false;
    }
    if (!matchesDoctorSpecialty(a.doctorSpecialty, specialtyFilter)) {
      return false;
    }
    if (normalizedQuery.isEmpty) return true;
    return a.id.toLowerCase().contains(normalizedQuery) ||
        (a.customId ?? '').toLowerCase().contains(normalizedQuery) ||
        a.patientName.toLowerCase().contains(normalizedQuery) ||
        a.doctorName.toLowerCase().contains(normalizedQuery) ||
        a.doctorSpecialty.toLowerCase().contains(normalizedQuery) ||
        a.doctorSpecialtyBn.toLowerCase().contains(normalizedQuery);
  }).toList();
}

/// Filters appointments by search query and optional specialty filter.
List<Appointment> filterAppointmentsBySearchAndSpecialty(
  Iterable<Appointment> appointments, {
  String specialtyFilter = 'all',
  String query = '',
}) {
  final normalizedQuery = query.trim().toLowerCase();
  return appointments.where((a) {
    if (!matchesDoctorSpecialty(a.doctorSpecialty, specialtyFilter)) {
      return false;
    }
    if (normalizedQuery.isEmpty) return true;
    return a.id.toLowerCase().contains(normalizedQuery) ||
        (a.customId ?? '').toLowerCase().contains(normalizedQuery) ||
        a.doctorName.toLowerCase().contains(normalizedQuery) ||
        a.doctorNameBn.toLowerCase().contains(normalizedQuery) ||
        a.doctorSpecialty.toLowerCase().contains(normalizedQuery) ||
        a.doctorSpecialtyBn.toLowerCase().contains(normalizedQuery);
  }).toList();
}

/// Parses clinic [date] (`YYYY-MM-DD`) and [time] (`HH:mm` or `HH:mm:ss`)
/// into a UTC-tagged [DateTime] representing Asia/Dhaka wall-clock time.
DateTime? parseClinicDateTimeUtc(String date, String time) {
  final dateParts = date.trim().split('-');
  if (dateParts.length != 3) return null;
  final year = int.tryParse(dateParts[0]);
  final month = int.tryParse(dateParts[1]);
  final day = int.tryParse(dateParts[2]);
  if (year == null || month == null || day == null) return null;

  final timeParts = time.trim().split(':');
  if (timeParts.length < 2) return null;
  final hour = int.tryParse(timeParts[0]);
  final minute = int.tryParse(timeParts[1]);
  final second = timeParts.length >= 3 ? (int.tryParse(timeParts[2]) ?? 0) : 0;
  if (hour == null || minute == null) return null;

  return DateTime.utc(year, month, day, hour, minute, second);
}

/// Patient call eligibility:
/// - Active statuses only (`UPCOMING`, `RESCHEDULED`, `IN_PROGRESS`).
/// - Must be paid (`paymentStatus != 'PENDING'`) and not `callClosed`.
/// - Open at any time (no scheduled start/end time gating).
bool canPatientJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  if (appointment.paymentStatus == 'PENDING') return false;
  if (appointment.callClosed) return false;
  return true;
}

/// Returns true when the patient's call is closed or no longer active.
bool isPatientJoinWindowExpired(
  Appointment appointment,
  DateTime clinicNowUtc,
) {
  if (!isActiveAppointmentStatus(appointment.status)) return true;
  return appointment.callClosed;
}

/// Doctor call eligibility:
/// - Active statuses only (`UPCOMING`, `RESCHEDULED`, `IN_PROGRESS`).
/// - Must not be `callClosed` (both participants exited).
/// - Open at any time so "Consult Now" works regardless of scheduled time.
bool canDoctorJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  if (appointment.callClosed) return false;
  return true;
}
