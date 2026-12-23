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

/// Filters active/upcoming appointments for [patientId].
List<Appointment> filterPatientUpcomingAppointments(
  Iterable<Appointment> appointments,
  String patientId,
) => appointments
    .where(
      (a) => a.patientId == patientId && isActiveAppointmentStatus(a.status),
    )
    .toList();

/// Filters appointments for [doctorId] by [statusFilter] ('ALL' or exact status).
List<Appointment> filterDoctorAppointments(
  Iterable<Appointment> appointments,
  String doctorId, {
  String statusFilter = 'ALL',
}) => appointments.where((a) {
  if (a.doctorId != doctorId) return false;
  if (statusFilter == 'ALL') return true;
  return a.status == statusFilter;
}).toList();

/// Filters active/upcoming appointments for [doctorId].
List<Appointment> filterDoctorUpcomingAppointments(
  Iterable<Appointment> appointments,
  String doctorId,
) => appointments
    .where((a) => a.doctorId == doctorId && isActiveAppointmentStatus(a.status))
    .toList();

/// Filters appointments for Admin oversight by [statusFilter], [specialtyFilter], and search [query].
List<Appointment> filterAdminAppointments(
  Iterable<Appointment> appointments, {
  String statusFilter = 'ALL',
  String specialtyFilter = 'all',
  String query = '',
}) {
  final normalizedQuery = query.trim().toLowerCase();
  return appointments.where((a) {
    if (statusFilter != 'ALL' && a.status != statusFilter) return false;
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
/// - `UPCOMING` / `RESCHEDULED`: `[start - 10m, start + 10m]` inclusive.
/// - `IN_PROGRESS`: `[start - 10m, start + 20m]` inclusive.
bool canPatientJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return false;

  final secondsFromStart = clinicNowUtc.difference(aptStartUtc).inSeconds;
  if (secondsFromStart < -600) return false;

  final maxSecondsAfterStart = appointment.status == 'IN_PROGRESS' ? 1200 : 600;
  return secondsFromStart <= maxSecondsAfterStart;
}

/// Returns true when the patient's join window has permanently elapsed.
bool isPatientJoinWindowExpired(
  Appointment appointment,
  DateTime clinicNowUtc,
) {
  if (!isActiveAppointmentStatus(appointment.status)) return true;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return true;

  final secondsFromStart = clinicNowUtc.difference(aptStartUtc).inSeconds;
  final maxSecondsAfterStart = appointment.status == 'IN_PROGRESS' ? 1200 : 600;
  return secondsFromStart > maxSecondsAfterStart;
}

/// Doctor call eligibility in Asia/Dhaka wall-clock time:
/// - Active statuses only (`UPCOMING`, `RESCHEDULED`, `IN_PROGRESS`).
/// - `[start - 10m, start + 20m]` inclusive.
bool canDoctorJoinCallAt(Appointment appointment, DateTime clinicNowUtc) {
  if (!isActiveAppointmentStatus(appointment.status)) return false;
  final aptStartUtc = parseClinicDateTimeUtc(
    appointment.date,
    appointment.time,
  );
  if (aptStartUtc == null) return false;

  final secondsFromStart = clinicNowUtc.difference(aptStartUtc).inSeconds;
  return secondsFromStart >= -600 && secondsFromStart <= 1200;
}
