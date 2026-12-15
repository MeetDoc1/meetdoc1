import 'package:flutter/foundation.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../../features/patient/services/ai_service.dart';
import 'voice_command_models.dart';
import 'voice_command_parser.dart';

/// Injectable controller coordinating on-device speech recognition (`speech_to_text`),
/// spoken replies (`flutter_tts`), instant local bilingual parsing, and FastAPI AI fallback.
class VoiceController extends ChangeNotifier {
  final SpeechToText _speech;
  final FlutterTts _tts;
  final AiService _aiService;
  final bool useNativePlugins;

  bool _speechReady = false;
  bool _isListening = false;
  bool _isProcessing = false;
  bool _ttsEnabled = true;
  String _liveTranscript = '';
  String? _errorMessage;

  VoiceController({
    SpeechToText? speech,
    FlutterTts? tts,
    AiService? aiService,
    this.useNativePlugins = true,
  })  : _speech = speech ?? SpeechToText(),
        _tts = tts ?? FlutterTts(),
        _aiService = aiService ?? AiService();

  bool get isListening => _isListening;
  bool get isProcessing => _isProcessing;
  bool get ttsEnabled => _ttsEnabled;
  String get liveTranscript => _liveTranscript;
  String? get errorMessage => _errorMessage;

  void toggleTts() {
    _ttsEnabled = !_ttsEnabled;
    if (!_ttsEnabled) {
      stopSpeaking();
    }
    notifyListeners();
  }

  Future<bool> _ensureSpeechInitialized() async {
    if (!useNativePlugins) return false;
    if (_speechReady) return true;
    try {
      _speechReady = await _speech.initialize(
        onStatus: (status) {
          if (status == 'done' || status == 'notListening') {
            _isListening = false;
            notifyListeners();
          }
        },
        onError: (err) {
          _isListening = false;
          _errorMessage = err.errorMsg;
          notifyListeners();
        },
      );
      return _speechReady;
    } catch (e) {
      _errorMessage = 'Speech recognition unavailable on this device.';
      notifyListeners();
      return false;
    }
  }

  Future<void> startListening({
    required String language,
    required void Function(String finalText) onFinalTranscript,
  }) async {
    _errorMessage = null;
    _liveTranscript = '';
    await stopSpeaking();

    final available = await _ensureSpeechInitialized();
    if (!available) {
      _errorMessage = language == 'bn'
          ? 'এই ডিভাইসে মাইক্রোফোন সাপোর্ট পাওয়া যায়নি। নিচে লিখে কমান্ড দিন।'
          : 'Microphone speech recognition is unavailable here. Type a command below.';
      notifyListeners();
      return;
    }

    String localeId = language == 'bn' ? 'bn_BD' : 'en_US';
    try {
      final locales = await _speech.locales();
      final prefix = language == 'bn' ? 'bn' : 'en';
      final match = locales.where((l) => l.localeId.toLowerCase().startsWith(prefix));
      if (match.isNotEmpty) {
        localeId = match.first.localeId;
      }
    } catch (_) {
      // Keep default localeId
    }

    _isListening = true;
    notifyListeners();

    try {
      await _speech.listen(
        listenOptions: SpeechListenOptions(
          listenMode: ListenMode.confirmation,
          partialResults: true,
          localeId: localeId,
          listenFor: const Duration(seconds: 12),
          pauseFor: const Duration(seconds: 3),
        ),
        onResult: (result) {
          _liveTranscript = result.recognizedWords.trim();
          notifyListeners();
          if (result.finalResult && _liveTranscript.isNotEmpty) {
            _isListening = false;
            notifyListeners();
            onFinalTranscript(_liveTranscript);
          }
        },
      );
    } catch (_) {
      _isListening = false;
      _errorMessage = language == 'bn'
          ? 'ভয়েস শোনা শুরু করা যায়নি।'
          : 'Could not start listening.';
      notifyListeners();
    }
  }

  Future<void> stopListening() async {
    if (useNativePlugins && _isListening) {
      try {
        await _speech.stop();
      } catch (_) {}
    }
    _isListening = false;
    notifyListeners();
  }

  /// Resolves transcript locally first (~0ms); falls back to FastAPI POST /voice-command for complex sentences.
  Future<VoiceCommandResult> resolveCommand({
    required String transcript,
    required String role,
    required String language,
  }) async {
    final clean = transcript.trim();
    _liveTranscript = clean;
    _errorMessage = null;

    final local = VoiceCommandParser.parseLocally(clean, role);
    if (local != null) {
      return local;
    }

    _isProcessing = true;
    notifyListeners();
    try {
      return await _aiService.parseVoiceCommand(
        transcript: clean,
        role: role,
        language: language,
      );
    } catch (_) {
      return const VoiceCommandResult(
        action: 'unknown',
        confidence: 'low',
        replyEn: "I didn't match that command. Try 'Find a cardiologist', 'Open appointments', or 'Ask Cura AI'.",
        replyBn: 'কমান্ডটি বোঝা যায়নি। বলুন "অ্যাপয়েন্টমেন্ট দেখাও", "হৃদরোগের ডাক্তার" বা "কিউরা এআই"।',
        source: 'local',
      );
    } finally {
      _isProcessing = false;
      notifyListeners();
    }
  }

  Future<void> speak(String text, String language) async {
    if (!_ttsEnabled || !useNativePlugins || text.trim().isEmpty) return;
    try {
      await _tts.setLanguage(language == 'bn' ? 'bn-BD' : 'en-US');
      await _tts.setSpeechRate(0.5);
      await _tts.speak(text);
    } catch (_) {
      // Ignore missing device TTS packs gracefully
    }
  }

  Future<void> stopSpeaking() async {
    if (!useNativePlugins) return;
    try {
      await _tts.stop();
    } catch (_) {}
  }

  @override
  void dispose() {
    stopListening();
    stopSpeaking();
    super.dispose();
  }
}
