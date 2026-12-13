import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../models/models.dart';
import '../../../state/app_state.dart';
import '../../../core/constants/specialties.dart';
import '../../../core/theme/app_theme.dart';

class AdminDoctorsTab extends StatefulWidget {
  final AppState state;

  const AdminDoctorsTab({super.key, required this.state});

  @override
  State<AdminDoctorsTab> createState() => _AdminDoctorsTabState();
}

class _AdminDoctorsTabState extends State<AdminDoctorsTab> {
  final _searchController = TextEditingController();
  String _searchQuery = '';
  int _selectedSegment = 0; // 0 = Active Doctors, 1 = Pending Requests

  String _initialForName(String name) {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return 'D';
    final cleaned = trimmed.replaceFirst(
      RegExp(r'^Dr\.?\s*', caseSensitive: false),
      '',
    );
    return (cleaned.isNotEmpty ? cleaned[0] : trimmed[0]).toUpperCase();
  }

  void _showApproveApplicationDialog(DoctorApplicationItem app) {
    final feeController = TextEditingController(text: '${app.consultationFee}');
    final messenger = ScaffoldMessenger.of(context);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Approve Doctor Request'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              app.fullName,
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
            ),
            const SizedBox(height: 4),
            Text(
              'BMDC: ${app.bmdcRegNumber} • ${app.specialty}',
              style: const TextStyle(
                fontSize: 12.5,
                color: AppColors.lightTextMuted,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: feeController,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Consultation Fee (৳)',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              final fee =
                  int.tryParse(feeController.text.trim()) ??
                  app.consultationFee;
              Navigator.pop(ctx);
              final res = await widget.state.approveDoctorApplication(
                app.id,
                consultationFee: fee,
              );
              if (!mounted) return;
              if (res.success) {
                setState(() {});
                messenger.showSnackBar(
                  SnackBar(
                    content: Text('${app.fullName} approved and activated!'),
                    backgroundColor: AppColors.success,
                  ),
                );
              } else {
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(res.error ?? 'Failed to approve application.'),
                    backgroundColor: AppColors.danger,
                  ),
                );
              }
            },
            child: const Text('Approve & Activate'),
          ),
        ],
      ),
    );
  }

  void _showRequestInfoDialog(DoctorApplicationItem app) {
    final msgController = TextEditingController(
      text: app.infoRequestMessage ?? '',
    );
    final messenger = ScaffoldMessenger.of(context);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request Additional Info'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Ask ${app.fullName} (BMDC: ${app.bmdcRegNumber}) for missing documents or details:',
                style: const TextStyle(fontSize: 13),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: msgController,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: 'Required Info / Documents',
                  hintText:
                      'e.g. Please upload a clearer BMDC certificate and NID copy.',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              final msg = msgController.text.trim();
              if (msg.isEmpty) return;
              Navigator.pop(ctx);
              final res = await widget.state.requestMoreInfoDoctorApplication(
                app.id,
                msg,
              );
              if (!mounted) return;
              if (res.success) {
                setState(() {});
                messenger.showSnackBar(
                  SnackBar(
                    content: Text('Info request sent to ${app.fullName}.'),
                    backgroundColor: AppColors.primary,
                  ),
                );
              } else {
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(res.error ?? 'Failed to request info.'),
                    backgroundColor: AppColors.danger,
                  ),
                );
              }
            },
            child: const Text('Send Request'),
          ),
        ],
      ),
    );
  }

  void _showEditApplicationModal(DoctorApplicationItem app) {
    final nameController = TextEditingController(text: app.fullName);
    final phoneController = TextEditingController(text: app.phone);
    final bmdcController = TextEditingController(text: app.bmdcRegNumber);
    final nidController = TextEditingController(text: app.nidNumber ?? '');
    final degreesController = TextEditingController(text: app.degrees);
    final specOptions = resolveSpecialtyOptions(widget.state.specialties);
    String selectedAppSpecialty = normalizeSpecialtyName(app.specialty);
    final specNames = specOptions
        .map((s) => s['name']?.toString() ?? '')
        .where((s) => s.isNotEmpty)
        .toList();
    if (!specNames.contains(selectedAppSpecialty)) {
      selectedAppSpecialty = specNames.contains('General Medicine')
          ? 'General Medicine'
          : specNames.first;
    }
    final affiliationController = TextEditingController(text: app.affiliation);
    final feeController = TextEditingController(text: '${app.consultationFee}');
    final notesController = TextEditingController(text: app.adminNotes ?? '');
    final messenger = ScaffoldMessenger.of(context);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Container(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 20,
          bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
        ),
        decoration: BoxDecoration(
          color: Theme.of(ctx).cardTheme.color,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Update Application — ${app.fullName}',
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: nameController,
                decoration: const InputDecoration(labelText: 'Full Name'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: phoneController,
                decoration: const InputDecoration(labelText: 'Phone'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: bmdcController,
                decoration: const InputDecoration(labelText: 'BMDC Registration'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: nidController,
                decoration: const InputDecoration(labelText: 'NID Number'),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: selectedAppSpecialty,
                isExpanded: true,
                menuMaxHeight: 320,
                decoration: const InputDecoration(labelText: 'Specialty'),
                items: specOptions.map((s) {
                  final name = s['name']?.toString() ?? '';
                  return DropdownMenuItem(
                    value: name,
                    child: Text(name, overflow: TextOverflow.ellipsis),
                  );
                }).toList(),
                onChanged: (val) {
                  if (val != null) {
                    setModalState(() => selectedAppSpecialty = val);
                  }
                },
              ),
              const SizedBox(height: 10),
              TextField(
                controller: degreesController,
                decoration: const InputDecoration(labelText: 'Degrees'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: affiliationController,
                decoration: const InputDecoration(labelText: 'Affiliation'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: feeController,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Consultation Fee (৳)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: notesController,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Admin Notes'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                height: 46,
                child: FilledButton(
                  onPressed: () async {
                    final fee =
                        int.tryParse(feeController.text.trim()) ??
                        app.consultationFee;
                    Navigator.pop(ctx);
                    final res = await widget.state.updateDoctorApplication(
                      applicationId: app.id,
                      fullName: nameController.text.trim(),
                      phone: phoneController.text.trim(),
                      bmdcRegNumber: bmdcController.text.trim(),
                      nidNumber: nidController.text.trim(),
                      degrees: degreesController.text.trim(),
                      specialty: selectedAppSpecialty,
                      affiliation: affiliationController.text.trim(),
                      consultationFee: fee,
                      adminNotes: notesController.text.trim(),
                    );
                    if (!mounted) return;
                    if (res.success) {
                      setState(() {});
                      messenger.showSnackBar(
                        const SnackBar(
                          content: Text('Application updated successfully.'),
                          backgroundColor: AppColors.success,
                        ),
                      );
                    } else {
                      messenger.showSnackBar(
                        SnackBar(
                          content: Text(
                            res.error ?? 'Failed to update application.',
                          ),
                          backgroundColor: AppColors.danger,
                        ),
                      );
                    }
                  },
                  child: const Text('Save Changes'),
                ),
              ),
            ],
          ),
        ),
      ),
      ),
    );
  }

  Future<void> _openCredentialDoc(DoctorCredentialDocument doc) async {
    final messenger = ScaffoldMessenger.of(context);
    final url = await widget.state.getDoctorCredentialUrl(doc.storagePath);
    if (!mounted) return;
    if (url == null) {
      messenger.showSnackBar(
        const SnackBar(
          content: Text('Unable to open document preview link.'),
          backgroundColor: AppColors.danger,
        ),
      );
      return;
    }
    await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  }

  void _showRejectApplicationDialog(DoctorApplicationItem app) {
    final reasonController = TextEditingController();
    final messenger = ScaffoldMessenger.of(context);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reject Doctor Request'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Rejecting ${app.fullName} (BMDC: ${app.bmdcRegNumber})',
              style: const TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reasonController,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Reason (optional)',
                hintText: 'e.g. BMDC number could not be verified',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
            onPressed: () async {
              final reason = reasonController.text.trim();
              Navigator.pop(ctx);
              final res = await widget.state.rejectDoctorApplication(
                app.id,
                reason: reason,
              );
              if (!mounted) return;
              if (res.success) {
                setState(() {});
                messenger.showSnackBar(
                  SnackBar(
                    content: Text('${app.fullName} request rejected.'),
                    backgroundColor: AppColors.warning,
                  ),
                );
              } else {
                messenger.showSnackBar(
                  SnackBar(
                    content: Text(res.error ?? 'Failed to reject application.'),
                    backgroundColor: AppColors.danger,
                  ),
                );
              }
            },
            child: const Text('Reject'),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _showAddDoctorModal([Doctor? existing]) {
    final isEditing = existing != null;
    final nameController = TextEditingController(text: existing?.name ?? '');
    final emailController = TextEditingController(text: existing?.email ?? '');
    final passwordController = TextEditingController();
    final bmdcController = TextEditingController(text: existing?.bmdcRegNumber ?? '');
    final degreesController = TextEditingController(text: existing?.degrees ?? '');
    final feeController = TextEditingController(text: existing != null ? '${existing.consultationFee}' : '1000');
    final specOptions = resolveSpecialtyOptions(widget.state.specialties);
    final specNames = specOptions
        .map((s) => s['name']?.toString() ?? '')
        .where((s) => s.isNotEmpty)
        .toList();
    String specialty = existing != null
        ? normalizeSpecialtyName(existing.specialty)
        : 'General Medicine';
    if (!specNames.contains(specialty)) {
      specialty = specNames.contains('General Medicine')
          ? 'General Medicine'
          : specNames.first;
    }
    String gender = existing?.gender ?? 'male';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.only(
            left: 20,
            right: 20,
            top: 20,
            bottom: MediaQuery.of(context).viewInsets.bottom + 20,
          ),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isEditing ? 'Edit Doctor Profile' : 'Add New BMDC Doctor',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: nameController,
                  decoration: const InputDecoration(labelText: 'Full Doctor Name (e.g. Dr. Sabrina Khan)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bmdcController,
                  decoration: const InputDecoration(labelText: 'BMDC Registration (e.g. A-62180)'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: specialty,
                  isExpanded: true,
                  menuMaxHeight: 320,
                  decoration: const InputDecoration(labelText: 'Clinical Specialty'),
                  items: specOptions.map((s) {
                    final name = s['name']?.toString() ?? '';
                    return DropdownMenuItem(
                      value: name,
                      child: Text(name, overflow: TextOverflow.ellipsis),
                    );
                  }).toList(),
                  onChanged: (val) {
                    if (val != null) setModalState(() => specialty = val);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: degreesController,
                  decoration: const InputDecoration(labelText: 'Medical Degrees (e.g. MBBS, FCPS)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: feeController,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Consultation Fee in ৳'),
                ),
                if (!isEditing) ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Doctor Login Email'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: passwordController,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: 'Initial Password (min 8 chars)'),
                  ),
                ],
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    onPressed: () async {
                      final name = nameController.text.trim();
                      if (name.isEmpty) return;

                      final fee = int.tryParse(feeController.text.trim()) ?? 1000;
                      ActionResult res;

                      if (isEditing) {
                        final updated = existing.copyWith(
                          name: name,
                          bmdcRegNumber: bmdcController.text.trim(),
                          degrees: degreesController.text.trim(),
                          specialty: specialty,
                          consultationFee: fee,
                        );
                        res = await widget.state.updateDoctor(updated);
                      } else {
                        if (emailController.text.trim().isEmpty || passwordController.text.length < 8) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Email and password (min 8 chars) are required.'),
                              backgroundColor: AppColors.danger,
                            ),
                          );
                          return;
                        }
                        final newDoc = Doctor(
                          id: '',
                          name: name,
                          nameBn: name,
                          degrees: degreesController.text.trim(),
                          specialty: specialty,
                          specialtyBn: specialty,
                          experienceYears: 8,
                          affiliation: 'Dhaka Central Medical Centre',
                          affiliationBn: 'ঢাকা সেন্ট্রাল মেডিকেল সেন্টার',
                          rating: 5.0,
                          reviewCount: 0,
                          languages: const ['English', 'Bengali'],
                          languagesBn: const ['ইংরেজি', 'বাংলা'],
                          consultationFee: fee,
                          nextAvailable: 'Available (Next 7 Days)',
                          nextAvailableBn: 'স্লট উপলব্ধ',
                          gender: gender,
                          isVerified: true,
                          status: 'active',
                          bmdcRegNumber: bmdcController.text.trim(),
                          email: emailController.text.trim(),
                          phone: '',
                          about: 'BMDC certified physician practicing telemedicine.',
                          aboutBn: 'বিএমডিসি নিবন্ধিত বিশেষজ্ঞ চিকিৎসক।',
                        );
                        res = await widget.state.addDoctor(newDoc, password: passwordController.text);
                      }

                      if (!ctx.mounted) return;
                      if (res.success) {
                        Navigator.pop(ctx);
                        if (mounted) setState(() {});
                      }
                      if (!mounted) return;
                      ScaffoldMessenger.of(this.context).showSnackBar(
                        SnackBar(
                          content: Text(
                            res.success
                                ? (isEditing ? 'Doctor updated in Supabase.' : 'Doctor provisioned in Supabase!')
                                : (res.error ?? 'Operation failed.'),
                          ),
                          backgroundColor: res.success ? AppColors.success : AppColors.danger,
                        ),
                      );
                    },
                    child: Text(isEditing ? 'Save Changes' : 'Register Doctor'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = widget.state.language;
    final applications = widget.state.doctorApplications;
    final pendingCount = applications
        .where((a) => a.status == 'PENDING' || a.status == 'INFO_REQUESTED')
        .length;
    final filteredApps = applications.where((app) {
      if (_searchQuery.isEmpty) return true;
      final q = _searchQuery.toLowerCase();
      return app.fullName.toLowerCase().contains(q) ||
          app.email.toLowerCase().contains(q) ||
          app.bmdcRegNumber.toLowerCase().contains(q) ||
          (app.nidNumber ?? '').toLowerCase().contains(q) ||
          app.specialty.toLowerCase().contains(q);
    }).toList();
    final doctors = widget.state.doctors.where((d) {
      if (_searchQuery.isEmpty) return true;
      return d.name.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          d.bmdcRegNumber.toLowerCase().contains(_searchQuery.toLowerCase()) ||
          d.specialty.toLowerCase().contains(_searchQuery.toLowerCase());
    }).toList();

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: const Text('Add Doctor'),
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        onPressed: () => _showAddDoctorModal(),
      ),
      body: Column(
        children: [
          // Segment Toggle: Active Doctors vs Pending Requests
          Container(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
            color: Theme.of(context).cardTheme.color,
            child: Row(
              children: [
                Expanded(
                  child: ChoiceChip(
                    selected: _selectedSegment == 0,
                    label: Center(
                      child: Text(
                        'Active Doctors (${widget.state.doctors.length})',
                      ),
                    ),
                    onSelected: (_) => setState(() => _selectedSegment = 0),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ChoiceChip(
                    selected: _selectedSegment == 1,
                    label: Center(
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('Pending Requests'),
                          if (pendingCount > 0) ...[
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 1,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.danger,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                '$pendingCount',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    onSelected: (_) => setState(() => _selectedSegment = 1),
                  ),
                ),
              ],
            ),
          ),

          // Search & Filter header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            color: Theme.of(context).cardTheme.color,
            child: TextField(
              controller: _searchController,
              onChanged: (val) => setState(() => _searchQuery = val),
              decoration: InputDecoration(
                hintText: _selectedSegment == 0
                    ? 'Search by doctor name, BMDC, or specialty...'
                    : 'Search requests by name, email, or BMDC...',
                prefixIcon: const Icon(Icons.search, size: 20),
                contentPadding: const EdgeInsets.symmetric(vertical: 8),
              ),
            ),
          ),

          if (_selectedSegment == 1)
            Expanded(
              child: filteredApps.isEmpty
                  ? const Center(
                      child: Padding(
                        padding: EdgeInsets.all(24),
                        child: Text(
                          'No doctor registration requests yet.\nNew doctor signups from Web or Mobile will appear here.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: AppColors.lightTextMuted),
                        ),
                      ),
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 90),
                      itemCount: filteredApps.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (context, idx) {
                        final app = filteredApps[idx];
                        final isApproved = app.status == 'APPROVED';
                        final statusColor = app.status == 'PENDING'
                            ? AppColors.warning
                            : app.status == 'INFO_REQUESTED'
                                ? Colors.blue
                                : isApproved
                                    ? AppColors.success
                                    : AppColors.danger;

                        return Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Theme.of(context).cardTheme.color,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppColors.lightBorder),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  CircleAvatar(
                                    radius: 22,
                                    backgroundColor:
                                        statusColor.withValues(alpha: 0.18),
                                    child: Text(
                                      _initialForName(app.fullName),
                                      style: TextStyle(
                                        color: statusColor,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          app.fullName,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 15,
                                          ),
                                        ),
                                        Text(
                                          'BMDC: ${app.bmdcRegNumber} • Fee: ৳${app.consultationFee}',
                                          style: const TextStyle(
                                            fontSize: 12,
                                            color: AppColors.primary,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                        Text(
                                          '${app.specialty} (${app.degrees})',
                                          style: const TextStyle(
                                            fontSize: 11.5,
                                            color: AppColors.lightTextMuted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color:
                                          statusColor.withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(999),
                                    ),
                                    child: Text(
                                      app.status == 'INFO_REQUESTED'
                                          ? 'INFO REQUESTED'
                                          : app.status,
                                      style: TextStyle(
                                        color: statusColor,
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                '${app.email}${app.phone.isNotEmpty ? ' • ${app.phone}' : ''}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.lightTextMuted,
                                ),
                              ),
                              Text(
                                'NID: ${app.nidNumber != null && app.nidNumber!.isNotEmpty ? app.nidNumber : 'Not provided'} • ${app.affiliation}',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppColors.lightTextMuted,
                                ),
                              ),
                              if (app.documents.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 6,
                                  runSpacing: 6,
                                  children: app.documents
                                      .map(
                                        (doc) => ActionChip(
                                          avatar: const Icon(
                                            Icons.description_outlined,
                                            size: 15,
                                          ),
                                          label: Text(
                                            doc.label,
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                            ),
                                          ),
                                          onPressed: () =>
                                              _openCredentialDoc(doc),
                                        ),
                                      )
                                      .toList(),
                                ),
                              ],
                              if (app.infoRequestMessage != null &&
                                  app.infoRequestMessage!.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(
                                  'Info Requested: ${app.infoRequestMessage}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Colors.blue,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ],
                              if (app.applicantResponse != null &&
                                  app.applicantResponse!.isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  'Doctor Reply: ${app.applicantResponse}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: AppColors.success,
                                  ),
                                ),
                              ],
                              if (app.rejectionReason != null &&
                                  app.rejectionReason!.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(
                                  'Reason: ${app.rejectionReason}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: AppColors.danger,
                                  ),
                                ),
                              ],
                              if (!isApproved) ...[
                                const Divider(height: 18),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  alignment: WrapAlignment.end,
                                  children: [
                                    OutlinedButton(
                                      onPressed: () =>
                                          _showEditApplicationModal(app),
                                      child: const Text('Update'),
                                    ),
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: Colors.blue,
                                      ),
                                      onPressed: () =>
                                          _showRequestInfoDialog(app),
                                      child: const Text('Request Info'),
                                    ),
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: AppColors.danger,
                                      ),
                                      onPressed: () =>
                                          _showRejectApplicationDialog(app),
                                      child: const Text('Reject'),
                                    ),
                                    FilledButton(
                                      onPressed: () =>
                                          _showApproveApplicationDialog(app),
                                      child: const Text('Approve'),
                                    ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        );
                      },
                    ),
            )
          else
          // Doctors List
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: doctors.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (context, idx) {
                final doc = doctors[idx];
                final isActive = doc.status == 'active';

                return Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardTheme.color,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.lightBorder),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 24,
                            backgroundColor: AppColors.primary,
                            child: Text(
                              _initialForName(doc.name),
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        lang == 'bn' ? doc.nameBn : doc.name,
                                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                                      ),
                                    ),
                                    const SizedBox(width: 4),
                                    if (doc.isVerified)
                                      const Icon(Icons.verified, color: AppColors.primary, size: 16),
                                  ],
                                ),
                                Text(
                                  'BMDC: ${doc.bmdcRegNumber} • Fee: ৳${doc.consultationFee}',
                                  style: const TextStyle(fontSize: 12, color: AppColors.primary, fontWeight: FontWeight.w600),
                                ),
                                Text(
                                  doc.specialty,
                                  style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.edit_outlined, size: 20),
                            onPressed: () => _showAddDoctorModal(doc),
                          ),
                        ],
                      ),
                      const Divider(height: 18),

                      // Action Toggles (Verification & Status)
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          // Verification Toggle
                          InkWell(
                            onTap: () {
                              widget.state.toggleDoctorVerification(doc.id);
                              setState(() {});
                            },
                            child: Row(
                              children: [
                                Icon(
                                  doc.isVerified ? Icons.check_circle : Icons.cancel_outlined,
                                  color: doc.isVerified ? AppColors.success : Colors.grey,
                                  size: 18,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  doc.isVerified ? 'Verified' : 'Unverified',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                    color: doc.isVerified ? AppColors.success : Colors.grey,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          // Status Switch
                          Row(
                            children: [
                              Text(
                                isActive ? 'Active' : 'Suspended',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                  color: isActive ? AppColors.primary : Colors.red,
                                ),
                              ),
                              const SizedBox(width: 6),
                              Switch(
                                value: isActive,
                                onChanged: (_) {
                                  widget.state.toggleDoctorStatus(doc.id);
                                  setState(() {});
                                },
                              ),
                            ],
                          ),
                        ],
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
