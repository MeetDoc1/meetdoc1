import type { TranslationSchema } from './types'

export const en: TranslationSchema = {
  nav: {
    brandTag: 'Telehealth',
    home: 'Home',
    findDoctors: 'Find Doctors',
    howItWorks: 'How It Works',
    specialties: 'Specialties',
    benefits: 'Key Benefits',
    aboutUs: 'About Us',
    faq: 'FAQ',
    login: 'Login',
    register: 'Register',
    registerAccount: 'Register Account',
    themeToggleLight: 'Switch to light mode',
    themeToggleDark: 'Switch to dark mode',
    langSwitch: 'Switch language to Bengali',
    langCurrent: 'EN',
    mobileMenuOpen: 'Open menu',
    mobileMenuClose: 'Close menu',
  },
  hero: {
    badgeText: '24/7 Virtual Consultations Available Now',
    titlePart1: 'Compassionate, Expert Healthcare',
    titleHighlight: 'At Your Fingertips.',
    subtitle:
      'Skip the waiting room. Connect with verified, board-certified doctors in under 15 minutes via secure HD video or audio. Get diagnoses, personalized treatment plans, and digital prescriptions sent to your local pharmacy.',
    ctaFind: 'Find a Doctor',
    ctaHow: 'See How It Works',
    ratingNum: '4.9 / 5 Rating',
    ratingSub: 'from 28,000+ patients',
    hipaaTitle: 'HIPAA Compliant',
    hipaaSub: 'Bank-grade 256-bit encryption',
    waitTitle: '< 15 Min Wait',
    waitSub: 'Average on-demand connect',
    showcaseTitle: 'Virtual Care Suite',
    showcaseTag: 'Telemedicine Platform',
    showcaseStatus: 'Online & Available 24/7',
    serviceVideoTitle: 'Instant Video Consultations',
    serviceVideoDesc: 'Encrypted HD video sessions with verified specialists in minutes',
    serviceVideoBadge: 'HD Video',
    serviceSpecialistTitle: 'Multi-Specialty Directory',
    serviceSpecialistDesc: 'Access board-certified doctors across 30+ medical clinical fields',
    serviceSpecialistBadge: '30+ Fields',
    serviceRxTitle: 'Direct E-Prescriptions',
    serviceRxDesc: 'Clinical prescriptions sent directly to your chosen local pharmacy',
    serviceRxBadge: 'Instant Rx',
    serviceRecordsTitle: 'Encrypted Health Portal',
    serviceRecordsDesc: 'Private consultation notes, lab requisitions, and care follow-up',
    serviceRecordsBadge: 'HIPAA Safe',
    showcaseCta: 'Explore Healthcare Services',
    floatRxTitle: 'E-Prescription Sent',
    floatRxSub: 'Direct to local pharmacy',
    floatSecurityTitle: '100% Confidential',
    floatSecuritySub: 'Encrypted & HIPAA-aligned',
  },
  search: {
    eyebrow: 'Instant Provider Directory',
    title: 'Find the Right Doctor For Your Needs',
    subtitle: 'Search over 1,200 licensed specialists by condition, symptom, or specialty.',
    placeholder: 'e.g. Fever, persistent cough, dermatologist, headache...',
    allSpecialties: 'All Specialties',
    searchBtn: 'Find Doctors',
    feedbackMsg: (term: string) =>
      `Searching for "${term}". Real-time doctor directory and database query filters will connect here!`,
    popularLabel: 'Popular Searches:',
    tags: [
      'General Physician',
      'Urgent Care',
      'Pediatrics',
      'Dermatology',
      'Mental Health',
      'Cardiology',
      'Prescription Refill',
      'Flu & Cough',
    ],
    specialtiesList: [
      'All Specialties',
      'Family Medicine & Primary Care',
      'Pediatrics (Child Health)',
      'Dermatology & Skin Care',
      'Mental Health & Therapy',
      'Cardiology & Heart Health',
      'Women’s Health & OB-GYN',
      'Urgent Care & Infections',
      'Allergy & Immunology',
      'Neurology',
    ],
    assurance1: 'Instant On-Demand Visits Available',
    assurance2: '340+ Doctors Online Now',
    assurance3: 'Same-Day Prescriptions',
  },
  howItWorks: {
    eyebrow: 'Simple & Seamless',
    heading: 'How MeetDoc Works',
    subheading:
      'Quality medical care in four straightforward steps.',
    steps: [
      {
        stepNumber: '01',
        title: 'Choose a Specialist',
        description:
          'Browse verified doctors by specialty, language, and ratings.',
        badgeText: '30+ Specialties',
        highlights: ['Vetted credentials', 'Patient ratings', 'By language'],
      },
      {
        stepNumber: '02',
        title: 'Join HD Video Call',
        description:
          'Connect in a private exam room from any device in under 15 minutes.',
        badgeText: 'Zero Waiting Rooms',
        highlights: ['HIPAA encrypted', 'Clear video', 'Any device'],
      },
      {
        stepNumber: '03',
        title: 'Care & Prescriptions',
        description:
          'Get an expert diagnosis and instant digital e-prescription.',
        badgeText: 'Instant E-Rx',
        highlights: ['E-prescriptions', 'Doctor notes', 'Care plan'],
      },
      {
        stepNumber: '04',
        title: 'Ongoing Follow-Up',
        description:
          'Access encrypted health records and message your doctor anytime.',
        badgeText: 'Continuous Care',
        highlights: ['Chat follow-up', 'Clinical notes', 'Care sync'],
      },
    ],
  },
  specialties: {
    eyebrow: 'Clinical Care',
    heading: 'Browse by Specialty',
    subheading:
      'Connect with certified clinicians across key medical specialties.',
    consultBtn: 'Consult',
    popularTag: 'Popular',
    items: [
      {
        title: 'Urgent Care',
        description:
          'Immediate care for flu, colds, fever, and infections.',
        wait: '',
        popular: true,
      },
      {
        title: 'Primary Care',
        description:
          'Routine checkups, lab reviews, and ongoing care.',
        wait: '',
        popular: true,
      },
      {
        title: 'Dermatology',
        description:
          'Expert evaluation for acne, rashes, and skin care.',
        wait: '',
        popular: true,
      },
      {
        title: 'Mental Health',
        description:
          'Confidential therapy for anxiety, stress, and wellness.',
        wait: '',
        popular: true,
      },
      {
        title: 'Pediatrics',
        description:
          'Dedicated pediatric care for infants and children.',
        wait: '',
        popular: false,
      },
      {
        title: 'Prescriptions',
        description:
          'Fast, secure e-prescriptions and refills.',
        wait: '',
        popular: false,
      },
      {
        title: 'Women’s Health',
        description:
          'Reproductive wellness and hormone consultations.',
        wait: '',
        popular: false,
      },
      {
        title: 'Cardiology',
        description:
          'Heart, blood pressure, and specialist care.',
        wait: '',
        popular: false,
      },
    ],
  },
  benefits: {
    eyebrow: 'Why Patients Trust MeetDoc',
    heading: 'Modern Telehealth Built Around You',
    subheading:
      'Fast, private medical care designed around your schedule.',
    verifiedStandard: 'Verified clinical standard',
    items: [
      {
        title: 'Board-Certified Physicians',
        description:
          'Every doctor passes strict license checks and clinical vetting.',
        badge: 'Verified',
      },
      {
        title: '24/7 On-Demand Access',
        description:
          'Consult an available physician anytime without booking weeks ahead.',
        badge: 'Always Open',
      },
      {
        title: 'Digital Prescriptions',
        description:
          'E-prescriptions and refills routed straight to your pharmacy.',
        badge: 'Instant E-Rx',
      },
      {
        title: 'Private & Encrypted',
        description:
          'Video visits and health records protected with 256-bit encryption.',
        badge: 'HIPAA Safe',
      },
      {
        title: 'Follow-Up Support',
        description:
          'Review visit notes and message your doctor after appointments.',
        badge: 'Ongoing Care',
      },
      {
        title: 'Transparent Pricing',
        description:
          'See exact consultation fees upfront with zero hidden charges.',
        badge: 'Upfront Fees',
      },
    ],
  },
  stats: {
    items: [
      {
        number: '1,200+',
        label: 'Licensed Doctors',
        description: '',
      },
      {
        number: '< 15 min',
        label: 'Avg. Connect Time',
        description: '',
      },
      {
        number: '98.7%',
        label: 'Patient Satisfaction',
        description: '',
      },
      {
        number: '250,000+',
        label: 'Completed Visits',
        description: '',
      },
    ],
  },
  testimonials: {
    eyebrow: 'Patient Stories',
    heading: 'Trusted by Patients',
    subheading:
      'Real feedback from MeetDoc consultations.',
    verifiedVisit: 'Verified Visit',
    items: [
      {
        author: 'Marcus Vance',
        role: 'Parent',
        location: 'Austin, TX',
        rating: 5,
        title: 'Fast help late at night',
        comment:
          'Spoke with a pediatrician in minutes and had our prescription sent right away.',
        consultType: 'Pediatrics Visit',
      },
      {
        author: 'Dr. Rebecca Miller',
        role: 'Researcher',
        location: 'Seattle, WA',
        rating: 5,
        title: 'Thorough and attentive',
        comment:
          'My physician reviewed every symptom carefully and explained my options clearly.',
        consultType: 'Primary Care Consult',
      },
      {
        author: 'Daniel Kim',
        role: 'Software Architect',
        location: 'Denver, CO',
        rating: 5,
        title: 'No waiting rooms',
        comment:
          'Joined a quick video visit while traveling and picked up my medication nearby.',
        consultType: 'Urgent Care Visit',
      },
    ],
  },
  faq: {
    eyebrow: 'FAQ',
    heading: 'Common Questions',
    subheading:
      'Quick answers about consultations, prescriptions, and privacy.',
    items: [
      {
        question: 'What conditions can MeetDoc doctors treat?',
        answer:
          'Common non-emergency illnesses, skin concerns, allergies, mental health, and chronic follow-ups.',
      },
      {
        question: 'Can MeetDoc physicians issue prescriptions?',
        answer:
          'Yes. Verified doctors send digital e-prescriptions after your visit when medically appropriate.',
      },
      {
        question: 'When can I speak with a doctor?',
        answer:
          'Start an on-demand consultation 24/7 or schedule a visit in advance.',
      },
      {
        question: 'Is my health information private and secure?',
        answer:
          'Yes. All video consultations and health records are protected with end-to-end encryption.',
      },
    ],
  },
  cta: {
    eyebrow: 'Start Feeling Better Today',
    heading: 'Ready to Speak with a Board-Certified Doctor?',
    description:
      'Connect in under 15 minutes. No waiting rooms, no stressful traffic, and no surprises. Accessible, compassionate healthcare on your schedule.',
    btnFind: 'Find a Doctor Now',
    btnRegister: 'Create Free Patient Account',
    badge1: 'HIPAA Compliant & Private',
    badge2: 'Available 24/7/365',
    badge3: 'Direct Pharmacy Routing',
  },
  footer: {
    emergencyTag: 'Medical Emergency Notice',
    emergencyText:
      'MeetDoc is intended for non-emergency medical consultations. If you are experiencing chest pain, severe difficulty breathing, sudden stroke-like symptoms, or any life-threatening emergency, please call 911 or go to the nearest emergency room immediately.',
    bio: 'Modern telemedicine platform connecting patients with licensed, board-certified physicians across all major specialties. Accessible, secure, and compassionate care 24/7.',
    hipaaAligned: 'HIPAA Aligned',
    sslEncrypted: '256-Bit SSL Encrypted',
    colPatients: 'For Patients',
    colSpecialties: 'Specialties',
    colProviders: 'For Providers',
    colContact: 'Contact & Support',
    phoneLabel: 'Support Phone',
    emailLabel: 'Inquiries Email',
    hoursLabel: 'Support Availability',
    hoursVal: '24/7 Virtual Assistance',
    socialHeading: 'Follow MeetDoc',
    rightsReserved: 'MeetDoc Telehealth Platform, Inc. All rights reserved.',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    hipaa: 'HIPAA Notice',
    accessibility: 'Accessibility',
    unconfiguredNotice: 'Placeholder contact for development. Configure prior to release.',
  },
  authNotice: {
    title: 'MeetDoc Access Portal',
    loginMessage:
      'Patient and Doctor login will be integrated with Supabase in the next milestone.',
    registerMessage:
      'Patient and Doctor registration accounts will be activated in the next development stage.',
    ctaMessage:
      'Account creation and secure registration will connect to Supabase authentication.',
    scheduledFor: 'Development Roadmap: Authentication & Dashboards Phase',
    closeBtn: 'Understand & Dismiss',
  },
  doctorsPage: {
    eyebrow: 'Certified Clinical Specialists',
    title: 'MeetDoc Provider Directory',
    subtitle:
      'Browse over 1,200 board-certified physicians, therapists, and specialists. Search freely and view credentials; login is only required when booking a consultation.',
    searchPlaceholder: 'Search by doctor name, specialty, condition, or hospital...',
    filterSpecialty: 'Specialty',
    filterAvailability: 'Availability',
    filterGender: 'Clinician Gender',
    allSpecialties: 'All Specialties',
    availAll: 'All Schedules',
    availToday: 'Available Today',
    availOnline: 'Online Now',
    genderAll: 'All Genders',
    genderFemale: 'Female Clinicians',
    genderMale: 'Male Clinicians',
    resultsCount: (count: number) => `Showing ${count} verified healthcare specialists`,
    onlineNow: 'Online Now',
    offline: 'Available by Schedule',
    yearsExp: 'yrs experience',
    verifiedBadge: 'Verified License',
    feeLabel: 'Consultation Fee',
    nextAvailable: 'Next slot',
    languagesLabel: 'Languages',
    bookBtn: 'Book Appointment',
    loginToBookTitle: 'Patient Login Required to Book',
    loginToBookDesc:
      'You are browsing our public directory. To secure an appointment slot with this physician, please sign in or register your patient account.',
    loginToBookBtn: 'Go to Sign In',
    cancelBtn: 'Close',
    noResultsTitle: 'No Specialists Found',
    noResultsDesc:
      'No doctors matched your exact filter combination. Try clearing your search keyword or broadening your specialty filter.',
    resetFilters: 'Reset All Filters',
  },
  aboutPage: {
    eyebrow: 'Our Healthcare Mission',
    title: 'Bridging Distance in Modern Healthcare',
    subtitle:
      'MeetDoc was founded on a simple principle: every individual deserves immediate access to world-class, board-certified medical guidance—without the friction of travel, waiting rooms, or surprise medical bills.',
    missionTitle: 'Our Mission',
    missionDesc:
      'To provide equitable, secure, and compassionate digital medical care 24/7/365, connecting patients with verified specialists through modern telehealth technology.',
    visionTitle: 'Our Vision',
    visionDesc:
      'A future where preventive medicine, chronic disease management, and urgent clinical triage are accessible in minutes from any device, anywhere.',
    qualityTitle: 'Clinical Excellence & Verification',
    qualityDesc:
      'Every physician in the MeetDoc network undergoes comprehensive primary-source license verification, clinical background review, and continuous quality audits.',
    securityTitle: 'Privacy & Security First',
    securityDesc:
      'We comply fully with HIPAA and global medical privacy standards. All video streams and health records utilize military-grade 256-bit encryption.',
    statsDoctors: '1,200+ Verified Doctors',
    statsSpecialties: '30+ Clinical Specialties',
    statsSatisfaction: '98.7% Patient Satisfaction',
    statsSecurity: '256-Bit Bank-Grade SSL',
    pillarsHeading: 'Our Guiding Principles',
    pillar1Title: 'Accessibility Without Compromise',
    pillar1Desc:
      'Healthcare should adapt to your life. Connect on demand in under 15 minutes from your smartphone, tablet, or laptop.',
    pillar2Title: 'Meaning-Preserving Communication',
    pillar2Desc:
      'Medical consultation requires precision. Our multi-language support ensures patients communicate comfortably in English and Bengali.',
    pillar3Title: 'Continuity of Comprehensive Care',
    pillar3Desc:
      'From direct pharmacy e-prescriptions to structured consultation notes, our platform supports continuous, collaborative patient recovery.',
    ctaHeading: 'Experience Modern Telehealth Today',
    ctaDesc:
      'Join over 250,000 patients who have simplified their medical care with MeetDoc.',
    ctaBtn: 'Browse Doctor Directory',
  },
  faqPage: {
    eyebrow: 'Knowledge Base',
    title: 'Frequently Asked Questions',
    subtitle:
      'Find clear answers to questions about virtual consultations, electronic prescriptions, technical requirements, and data privacy.',
    searchPlaceholder: 'Search FAQs (e.g. prescription, insurance, privacy, emergency)...',
    categories: {
      all: 'All Categories',
      general: 'General & Service',
      consults: 'Video Consultations',
      rx: 'Prescriptions & Pharmacies',
      privacy: 'Privacy & HIPAA Security',
      billing: 'Fees & Payment',
    },
    noResults: 'No questions matched your search query. Please try different keywords.',
  },
  auth: {
    loginTitle: 'Welcome Back to MeetDoc',
    loginSubtitle: 'Sign in to access your consultations, medical records, and appointments.',
    emailLabel: 'Email Address',
    passwordLabel: 'Password',
    rememberMe: 'Remember this device',
    forgotPassword: 'Forgot password?',
    signInBtn: 'Sign In to Portal',
    noAccount: "Don't have an account?",
    registerLink: 'Create an account',
    registerTitle: 'Create Your MeetDoc Account',
    registerSubtitle: 'Get started with virtual consultations and continuous care.',
    tabPatient: 'Patient Account',
    tabDoctor: 'Provider Registration',
    nameLabel: 'Full Legal Name',
    confirmPasswordLabel: 'Confirm Password',
    licenseLabel: 'Medical License / Registration ID',
    specialtyLabel: 'Clinical Specialty',
    termsAgreement: 'I agree to the Terms of Service, Privacy Policy, and HIPAA Notice.',
    createAccountBtn: 'Register Account',
    haveAccount: 'Already have an account?',
    loginLink: 'Sign In here',
    supabaseNoticeTitle: 'Supabase Authentication Readiness',
    supabaseNoticeDesc:
      'This form is fully configured for Supabase Auth integration. Form state and validation are active; authentication requests will connect to your Supabase backend in the next phase.',
    mockSubmitNotice:
      'Form submitted for validation. Supabase Auth backend will be connected in Phase 3.',
  },
  dashboard: {
    overview: 'Overview',
    appointments: 'Appointments',
    findDoctors: 'Find Doctors',
    aiAssistant: 'AI Medical Assistant',
    medicalRecords: 'Medical Records',
    notifications: 'Notifications',
    profile: 'Profile & Settings',
    schedule: 'Weekly Schedule',
    patients: 'Assigned Patients',
    consultations: 'Consultation History',
    doctorManagement: 'Doctor Directory',
    patientManagement: 'Patient Records',
    financialLedger: 'Financial Ledger',
    reviewsDisputes: 'Reviews & Disputes',
    auditSessions: 'Active Sessions & Audit',
    analyticsReports: 'Analytics & Reports',
    rolePatient: 'Patient',
    roleDoctor: 'Doctor',
    roleAdmin: 'Administrator',
    switchRole: 'Switch Role',
    signOut: 'Sign Out',
    backToHome: 'Back to Home',
    welcomeBack: 'Welcome back',
    search: 'Search',
    filter: 'Filter',
    all: 'All',
    upcoming: 'Upcoming',
    completed: 'Completed',
    cancelled: 'Cancelled',
    rescheduled: 'Rescheduled',
    noShow: 'No-Show',
    paid: 'Paid',
    refunded: 'Refunded',
    joinCall: 'Join Video Consultation',
    rescheduleBtn: 'Reschedule',
    cancelBtn: 'Cancel Appointment',
    viewDetails: 'View Details',
    exportCsv: 'Export to CSV',
    saveChanges: 'Save Changes',
    fee: 'Fee',
    bdtSymbol: '৳',
  },
}
