import 'package:flutter/foundation.dart';
import 'voice_command_models.dart';

typedef VoiceCommandHandler = void Function(VoiceCommandResult result);

/// Bridges the global floating Mic overlay (mounted on every screen in `app.dart`)
/// with whichever role shell (`PatientShell`, `DoctorShell`, `AdminShell`) is currently active.
class VoiceNavigationBus extends ChangeNotifier {
  static final VoiceNavigationBus instance = VoiceNavigationBus._();
  VoiceNavigationBus._();

  VoiceCommandHandler? _activeHandler;
  bool _isInLiveCall = false;

  bool get isInLiveCall => _isInLiveCall;

  void registerHandler(VoiceCommandHandler handler) {
    _activeHandler = handler;
  }

  void unregisterHandler(VoiceCommandHandler handler) {
    if (_activeHandler == handler) {
      _activeHandler = null;
    }
  }

  void setLiveCallActive(bool active) {
    if (_isInLiveCall != active) {
      _isInLiveCall = active;
      notifyListeners();
    }
  }

  bool dispatch(VoiceCommandResult result) {
    final handler = _activeHandler;
    if (handler == null) return false;
    handler(result);
    return true;
  }
}
