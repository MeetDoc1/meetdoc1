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
  if (!clinicNowUtc.isAfter(endUtc)) return appointment.status;

  if (appointment.status == 'IN_PROGRESS') {
    if (appointment.callClosed ||
        (!appointment.doctorInCall && !appointment.patientInCall)) {
      return 'COMPLETED';
    }
    final heartbeatUtc = appointment.callLastHeartbeatAt?.toUtc();
    if (heartbeatUtc != null) {
      final heartbeatClinicClock = heartbeatUtc.add(const Duration(hours: 6));
      if (clinicNowUtc.difference(heartbeatClinicClock) >
          staleCallHeartbeatTimeout) {
        return (!appointment.doctorEverJoined &&
                !appointment.patientEverJoined)
            ? 'NO_SHOW'
            : 'COMPLETED';
      }
    }
    return 'IN_PROGRESS';
  }
  return 'NO_SHOW';
}

/// Filters active/upcoming appointments for [patientId].
List<Appointment> filterPatientUpcomingAppointments(
  Iterable<Appointment> appointments,
  String patientId, {
  DateTime? clinicNowUtc,
}) => appointments
    .where(
      (a) =>
          a.patientId == patientId &&
          isActiveAppointmentStatus(
            effectiveAppointmentStatus(a, clinicNowUtc),
          ),
    )
    .toList();

/// Filters appointments for [doctorId] by [statusFilter] ('ALL' or exact status).
List<Appointment> filterDoctorAppointments(
  Iterable<Appointment> appointments,
  String doctorId, {
  String statusFilter = 'ALL',
  DateTime? clinicNowUtc,
}) => appointments.where((a) {
  if (a.doctorId != doctorId) return false;
  if (statusFilter == 'ALL') return true;
  return effectiveAppointmentStatus(a, clinicNowUtc) == statusFilter;
}).toList();

/// Filters active/upcoming appointments for [doctorId].
List<Appointment> filterDoctorUpcomingAppointments(
  Iterable<Appointment> appointments,
  String doctorId, {
  DateTime? clinicNowUtc,
}) => appointments
    .where(
      (a) =>
          a.doctorId == doctorId &&
          isActiveAppointmentStatus(
            effectiveAppointmentStatus(a, clinicNowUtc),
          ),
    )
    .toList();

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

/// Patient call eligibility in Asia/Dhaka wall-clock time:
/// - Active statuses only (`UPCOMING`, `RESCHEDULED`, `IN_PROGRESS`).
/// - Must be paid (`paymentStatus != 'PENDING'`) and not `callClosed`.
/// - Cannot enter before scheduled start time (no 10-minute early join).
/// - If `IN_PROGRESS` (doctor entered), remains joinable past end time until both exit.
/// - If slot end time passed and doctor has not entered (`status != 'IN_PROGRESS'`), blocked.
bool canPatientJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  if (appointment.paymentStatus == 'PENDING') return false;
  if (appointment.callClosed) return false;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return false;

  if (clinicNowUtc.isBefore(aptStartUtc)) return false;
  if (appointment.status == 'IN_PROGRESS') return true;

  final duration = appointment.durationMinutes > 0
      ? appointment.durationMinutes
      : 20;
  final aptEndUtc = aptStartUtc.add(Duration(minutes: duration));
  return !clinicNowUtc.isAfter(aptEndUtc);
}

/// Returns true when the patient's join window has permanently elapsed or closed.
bool isPatientJoinWindowExpired(
  Appointment appointment,
  DateTime clinicNowUtc,
) {
  if (!isActiveAppointmentStatus(appointment.status)) return true;
  if (appointment.callClosed) return true;
  if (appointment.status == 'IN_PROGRESS') return false;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return true;

  final duration = appointment.durationMinutes > 0
      ? appointment.durationMinutes
      : 20;
  final aptEndUtc = aptStartUtc.add(Duration(minutes: duration));
  return clinicNowUtc.isAfter(aptEndUtc);
}

/// Doctor call eligibility in Asia/Dhaka wall-clock time:
/// - Active statuses only (`UPCOMING`, `RESCHEDULED`, `IN_PROGRESS`).
/// - Must not be `callClosed` (both participants exited).
/// - Only clickable once scheduled appointment start time has arrived.
bool canDoctorJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  if (appointment.callClosed) return false;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return false;

  return !clinicNowUtc.isBefore(aptStartUtc);
}
