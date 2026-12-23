import 'package:flutter/material.dart';
import 'core/supabase/supabase_config.dart';
import 'app.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SupabaseConfig.initialize();
  runApp(const MeetDocApp());
}
