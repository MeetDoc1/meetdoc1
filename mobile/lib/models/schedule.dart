class TimeInterval {
  String startTime; // "HH:mm" (e.g. "10:00")
  String endTime;   // "HH:mm" (e.g. "13:00")

  TimeInterval({
    required this.startTime,
    required this.endTime,
  });

  Map<String, dynamic> toJson() => {
        'startTime': startTime,
        'endTime': endTime,
      };

  factory TimeInterval.fromJson(Map<String, dynamic> json) => TimeInterval(
        startTime: json['startTime'] as String,
        endTime: json['endTime'] as String,
      );

  TimeInterval copyWith({String? startTime, String? endTime}) => TimeInterval(
        startTime: startTime ?? this.startTime,
        endTime: endTime ?? this.endTime,
      );
}

class DoctorScheduleDay {
  final String day; // 'Monday' .. 'Sunday'
  bool isAvailable;
  List<TimeInterval> intervals;
  String startTime; // legacy fallback
  String endTime;   // legacy fallback
  int slotDurationMinutes; // 20

  DoctorScheduleDay({
    required this.day,
    required this.isAvailable,
    List<TimeInterval>? intervals,
    this.startTime = '07:00',
    this.endTime = '22:00',
    this.slotDurationMinutes = 20,
  }) : intervals = intervals ??
            (isAvailable
                ? [TimeInterval(startTime: startTime, endTime: endTime)]
                : []);

  DoctorScheduleDay copyWith({
    String? day,
    bool? isAvailable,
    List<TimeInterval>? intervals,
    String? startTime,
    String? endTime,
    int? slotDurationMinutes,
  }) {
    return DoctorScheduleDay(
      day: day ?? this.day,
      isAvailable: isAvailable ?? this.isAvailable,
      intervals: intervals ?? this.intervals.map((i) => i.copyWith()).toList(),
      startTime: startTime ?? this.startTime,
      endTime: endTime ?? this.endTime,
      slotDurationMinutes: slotDurationMinutes ?? this.slotDurationMinutes,
    );
  }
}

class BlackoutDate {
  final String id;
  final String doctorId;
  final String date; // YYYY-MM-DD
  final String reason;
  final String? reasonBn;

  BlackoutDate({
    required this.id,
    required this.doctorId,
    required this.date,
    required this.reason,
    this.reasonBn,
  });
}
