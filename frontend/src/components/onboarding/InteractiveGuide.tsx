"use client"

import { useState, useEffect } from 'react';
import { X, ChevronRight, MessageCircle, Star } from 'lucide-react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { jwtDecode } from 'jwt-decode';

// Mascot name
const MASCOT_NAME = "Sky";

type UserRole = 'student' | 'adviser' | 'admin' | 'member' | 'manager';

interface GuideStep {
  title: string;
  text: string;
  image: string;
  roles?: UserRole[];
}

// Page-specific guides for different roles
const PAGE_GUIDES: Record<string, GuideStep> = {
  // Portal Home - Welcome message
  '/': {
    title: "Welcome to ScholarFlow!",
    text: `Hello, I am ${MASCOT_NAME} and I am here to guide you throughout this whole site, but I will not be restrictive as I will give you freedom to choose wherever, so click what interests you the most!`,
    image: "/mascot-happy.png"
  },
  // Academic Dashboard - shown to all, message varies by role
  '/dashboard': {
    title: "Welcome to your Dashboard!",
    text: "This is your unified Dashboard! Here you can see your project progress, team overview, and — if you have an academic profile — your courses, consultation logs, and role-specific insights all in one place.",
    image: "/mascot-happy.png"
  },
  // Courses - shown to all, same URL /scholar/courses
  '/scholar/courses': {
    title: "Courses",
    text: "This is the Courses page! Here you can browse and manage courses. Students can enroll using a course key, while advisers and admins can view all courses, check group assignments, and generate enrollment keys.",
    image: "/mascot-thinking.png"
  },
  // Schedule - Student (Consultation Schedule/Booking)
  '/scholar/booking': {
    title: "Book Consultations",
    text: "This is where you book consultation slots with your adviser! Browse available time slots, select a convenient time, and submit your booking request. Make sure to prepare your questions or concerns before the meeting.",
    image: "/mascot-guide.png",
    roles: ['student', 'member']
  },
  // Schedule - Adviser (My Schedule)
  '/scholar/schedule': {
    title: "Manage Your Schedule",
    text: "This is your consultation schedule management page! Here you can set your available time slots for students to book, view upcoming confirmed consultations, and manage your availability throughout the semester.",
    image: "/mascot-guide.png",
    roles: ['adviser', 'admin', 'manager']
  },
  // Calendar - single real route
  '/scholar/calendar': {
    title: "Academic Calendar",
    text: "This is the Academic Calendar! View important academic events, deadlines, and consultation schedules. Admins and advisers can create and edit events, while students have a read-only view to stay on top of key dates.",
    image: "/mascot-thinking.png"
  },
  // Workspace Sync - Admin only
  '/scholar/workspace-sync': {
    title: "Course Sync",
    text: "This is the Course Sync page for administrators! Here you can connect Google Workspace resources, manage shared drives, and configure automatic synchronization of documents and calendars across the academic portal.",
    image: "/mascot-thinking.png",
    roles: ['admin']
  },
  // Boards
  '/boards': {
    title: "Team Boards",
    text: "This is the Team Boards page! Here you can see an overview of all your teams. Click on any team card to see detailed information including members, current project status, checkpoints, and recent activity.",
    image: "/mascot-guide.png"
  },
  // Tasks
  '/tasks': {
    title: "Task Management",
    text: "This is the Task Management workspace! There are two boards here: the Advisor Board contains locked WBS tasks synced from Google Sheets — team members can ONLY drag them to update progress, never delete them. The Team Board is for internal tasks your team creates freely. Use the priority swimlanes to stay organized and drag cards between columns to update status.",
    image: "/mascot-thinking.png"
  },
  // Sheets / Sync WBS
  '/sheets': {
    title: "Sync WBS",
    text: "This is where advisers sync a Work Breakdown Structure! The student team creates their WBS in Google Sheets, makes the link shareable, and gives it to you. Paste the link here and ScholarFlow will automatically generate all the tasks in the Advisor Board. Once synced, tasks are locked — the team can only drag their progress.",
    image: "/mascot-thinking.png",
    roles: ['adviser', 'admin', 'manager']
  },
  // Team
  '/team': {
    title: "Team Members",
    text: "This page shows all members of your organization or team. You can see their roles, contact information, and current assignments. Managers can also invite new members or update existing member permissions here.",
    image: "/mascot-guide.png"
  },
  // PM Calendar
  '/calendar': {
    title: "Project Calendar",
    text: "This is your Project Calendar! View all team events, meetings, and deadlines in one place. It syncs with Google Calendar so your schedules stay up to date automatically.",
    image: "/mascot-guide.png"
  },
  // PM Drive
  '/drive': {
    title: "Google Drive",
    text: "This is the Drive integration! Access your team's shared Google Drive files directly from here. Browse folders, view documents, and stay organized without leaving ScholarFlow.",
    image: "/mascot-thinking.png"
  },
  // PM Analytics (Manager/Admin only)
  '/analytics': {
    title: "Project Analytics",
    text: "This is the Analytics dashboard! View detailed charts and metrics about your team's performance, task completion rates, sprint velocity, and project health. Use these insights to make data-driven decisions.",
    image: "/mascot-thinking.png",
    roles: ['adviser', 'admin', 'manager']
  },
  // PM Settings (Manager/Admin only)
  '/settings': {
    title: "Organization Settings",
    text: "This is the Settings page where managers and admins can configure organization details, manage team preferences, and customize the workspace to fit your project needs.",
    image: "/mascot-guide.png",
    roles: ['adviser', 'admin', 'manager']
  },
};

// Admin panel pages
const ADMIN_PAGES: Record<string, GuideStep> = {
  '/scholar/admin/accounts': {
    title: "Accounts Management",
    text: "This is the Accounts Management page for administrators! Here you can create new accounts, manage existing users, assign roles (Admin, Adviser, Student), and handle account-related issues across the academic portal.",
    image: "/mascot-thinking.png",
    roles: ['admin']
  },
  '/scholar/admin/data-integrity': {
    title: "Data Integrity",
    text: "This page helps administrators ensure data consistency across the system. You'll see alerts for groups without advisers, courses without assigned groups, and other data issues that need attention to maintain a healthy academic workflow.",
    image: "/mascot-thinking.png",
    roles: ['admin']
  },
  '/scholar/admin/adviser-availability': {
    title: "Adviser Availability",
    text: "This page shows the availability status of all advisers in the system. You can see their current workload, how many groups they're advising, and their consultation schedule availability. Useful for balancing adviser assignments.",
    image: "/mascot-thinking.png",
    roles: ['admin']
  },
  '/scholar/admin/semester-readiness': {
    title: "Semester Readiness",
    text: "This dashboard helps you prepare for a new semester! Check if all courses have assigned advisers, if groups are properly formed, and if the system is ready for student enrollment. It provides a readiness score and actionable items.",
    image: "/mascot-thinking.png",
    roles: ['admin']
  }
};

// Adviser-specific pages
const ADVISER_PAGES: Record<string, GuideStep> = {
  '/scholar/adviser/follow-ups': {
    title: "Follow-ups Management",
    text: "This page helps you track and manage follow-ups with your advisee groups. You can see which groups need attention, record follow-up actions, and ensure no group falls through the cracks during the academic process.",
    image: "/mascot-thinking.png",
    roles: ['adviser', 'admin', 'manager']
  }
};

// Feedback reminder guide — shown after a user has explored the app
const FEEDBACK_GUIDE: GuideStep = {
  title: "You're all set! ⭐",
  text: `Looks like you've explored ScholarFlow! If you enjoyed using it, please tap the green ★ Rate Us button at the bottom-right to leave a quick rating — it means a lot! And if you spot any bugs or have suggestions, the blue 🐛 button right below Rate Us is your direct line to us. We read every report!`,
  image: "/mascot-happy.png"
};

// Combine all page guides
const ALL_PAGE_GUIDES: Record<string, GuideStep> = {
  ...PAGE_GUIDES,
  ...ADMIN_PAGES,
  ...ADVISER_PAGES
};

// Google Form opened by the "Rate Us" button
const RATING_FORM_URL = 'https://forms.gle/AXL1EWbyAk6QcHLs9';

// ── Rate Us Button ─────────────────────────────────────────────────────────────
export function RateUsButton() {
  return (
    <a
      href={RATING_FORM_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-24 right-6 z-[9998] flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-emerald-500/25 transition-all hover:scale-105 active:scale-95"
      title="Rate ScholarFlow"
    >
      <Star className="w-4 h-4 fill-white" />
      Rate Us
    </a>
  );
}
// ───────────────────────────────────────────────────────────────────────────────

interface OnboardingState {
  hasSeenWelcome: boolean;
  visitedPages: string[];
  lastRole?: string;
}

function normalizeRole(value: unknown): UserRole {
  const role = String(value || '').trim().toLowerCase();
  if (role === 'admin') return 'admin';
  if (role === 'adviser' || role === 'advisers' || role === 'manager') return 'adviser';
  if (role === 'student') return 'student';
  return 'member';
}

function getEffectiveRole(): UserRole {
  if (typeof window === 'undefined') return 'member';
  
  // Try scholar profile first
  const scholarProfile = localStorage.getItem('scholar_profile');
  if (scholarProfile) {
    try {
      const profile = JSON.parse(scholarProfile);
      const role = normalizeRole(profile.scholarsyncRole || profile.role || profile.accountRole);
      if (role) return role;
    } catch { }
  }
  
  // Try JWT token
  const token = localStorage.getItem('auth_token') || localStorage.getItem('token');
  if (token) {
    try {
      const decoded: any = jwtDecode(token);
      const role = normalizeRole(decoded.scholarsyncRole || decoded.role);
      if (role) return role;
    } catch { }
  }
  
  // Try user object
  const userStr = localStorage.getItem('user');
  if (userStr) {
    try {
      const user = JSON.parse(userStr);
      const role = normalizeRole(user.scholarsyncRole || user.role);
      if (role) return role;
    } catch { }
  }
  
  return 'member';
}

function getGuideKey(pathname: string, role: UserRole): string | null {
  // Check for exact match first
  if (ALL_PAGE_GUIDES[pathname]) {
    const guide = ALL_PAGE_GUIDES[pathname];
    if (!guide.roles || guide.roles.includes(role)) {
      return pathname;
    }
  }
  
  // Check for role-specific variants
  const roleKey = `${pathname}/${role}`;
  if (PAGE_GUIDES[roleKey]) {
    return roleKey;
  }
  
  // For Academic portal pages without role-specific guides, try the base path
  if (pathname.startsWith('/scholar/')) {
    // Try to match the base scholar path
    const basePath = pathname.split('/').slice(0, 3).join('/');
    if (ALL_PAGE_GUIDES[basePath]) {
      const guide = ALL_PAGE_GUIDES[basePath];
      if (!guide.roles || guide.roles.includes(role)) {
        return basePath;
      }
    }
  }
  
  return null;
}

function loadOnboardingState(): OnboardingState {
  if (typeof window === 'undefined') return { hasSeenWelcome: false, visitedPages: [] };
  try {
    const saved = localStorage.getItem('scholarflow_onboarding');
    if (saved) return JSON.parse(saved);
  } catch (_e) { /* ignore */ }
  return { hasSeenWelcome: false, visitedPages: [] };
}

function saveOnboardingState(state: OnboardingState) {
  try {
    localStorage.setItem('scholarflow_onboarding', JSON.stringify(state));
  } catch (_e) { /* ignore */ }
}

export default function InteractiveGuide() {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [currentStep, setCurrentStep] = useState<GuideStep | null>(null);
  const [displayedText, setDisplayedText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>('member');
  const [loaded, setLoaded] = useState(false);

  // Load user role on mount and mark as loaded
  useEffect(() => {
    setUserRole(getEffectiveRole());
    setLoaded(true);
  }, []);

  // Track the guide for the current page (used by ? button even after dismiss)
  const [pageGuide, setPageGuide] = useState<GuideStep | null>(null);

  // Handle route changes - only after localStorage is ready
  useEffect(() => {
    if (!pathname || !loaded) return;

    const role = getEffectiveRole();
    setUserRole(role);

    const guideKey = getGuideKey(pathname, role);
    if (!guideKey) {
      setPageGuide(null);
      return;
    }

    const guide = ALL_PAGE_GUIDES[guideKey];
    setPageGuide(guide);

    // Check if user has already seen this page's guide
    const state = loadOnboardingState();
    const hasSeenThisPage = state.visitedPages.includes(guideKey);

    // Portal home: only show once ever (tracked by hasSeenWelcome)
    if (guideKey === '/') {
      if (state.hasSeenWelcome) return;
      saveOnboardingState({ ...state, hasSeenWelcome: true, visitedPages: [...state.visitedPages, guideKey] });
    } else {
      // Other pages: only auto-show once per page
      if (hasSeenThisPage) return;
      saveOnboardingState({ ...state, visitedPages: [...state.visitedPages, guideKey] });
    }

    setCurrentStep(guide);
    setIsVisible(true);
    setIsMinimized(false);
  }, [pathname, loaded]);

  // Typewriter effect
  useEffect(() => {
    if (!isVisible || isMinimized || !currentStep) return;
    
    setIsTyping(true);
    setDisplayedText("");
    
    let i = 0;
    const text = currentStep.text;
    const speed = 25; // ms per character
    
    const timer = setInterval(() => {
      if (i < text.length) {
        setDisplayedText(text.substring(0, i + 1));
        i++;
      } else {
        setIsTyping(false);
        clearInterval(timer);
      }
    }, speed);
    
    return () => clearInterval(timer);
  }, [currentStep, isVisible, isMinimized]);

  const handleDismiss = () => {
    setIsVisible(false);
    setIsMinimized(false);
  };

  const handleMinimize = () => {
    setIsMinimized(true);
  };

  const handleResume = () => {
    setIsMinimized(false);
    setIsVisible(true);
  };

  const handleFinishTyping = () => {
    if (isTyping && currentStep) {
      setDisplayedText(currentStep.text);
      setIsTyping(false);
    }
  };

  const handleReplay = () => {
    if (!pageGuide) return;
    setCurrentStep(pageGuide);
    setIsVisible(true);
    setIsMinimized(false);
  };

  // ? button — always visible when a guide exists for this page and Sky is dismissed
  const showReplayButton = !isVisible && !isMinimized && !!pageGuide;

  // Minimized state - floating button
  if (isMinimized) {
    return (
      <button 
        onClick={handleResume}
        className="fixed bottom-6 left-6 z-[9999] p-4 bg-emerald-500 text-white rounded-full shadow-2xl hover:scale-110 transition-transform animate-bounce"
        title={`Resume - ${MASCOT_NAME} is here to help!`}
      >
        <MessageCircle size={28} />
      </button>
    );
  }

  if (showReplayButton) {
    return (
      <button
        onClick={handleReplay}
        className="fixed bottom-6 left-6 z-[9999] w-12 h-12 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full shadow-xl hover:scale-110 transition-all duration-200 flex items-center justify-center font-black text-lg"
        title={`Ask ${MASCOT_NAME} about this page`}
      >
        ?
      </button>
    );
  }

  if (!isVisible || !currentStep) return null;

  return (
    <div className="fixed bottom-0 left-4 z-[9999] flex flex-row-reverse items-end gap-4 max-w-[580px] animate-in slide-in-from-bottom-8 duration-500">
      
      {/* Dialogue Box */}
      <div className="bg-white dark:bg-slate-900 border-2 border-emerald-500/30 rounded-3xl p-7 shadow-2xl relative mb-16 min-w-[300px]">
        {/* Triangle pointer */}
        <div className="absolute -left-3 bottom-12 w-6 h-6 bg-white dark:bg-slate-900 border-b-2 border-l-2 border-emerald-500/30 transform rotate-45 z-[-1]"></div>
        
        <div className="flex justify-between items-center mb-4">
            <h3 className="font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest text-sm">
              {currentStep.title}
            </h3>
            <div className="flex gap-2">
                <button onClick={handleMinimize} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                    <span className="text-xl leading-none">-</span>
                </button>
                <button onClick={handleDismiss} className="text-gray-400 hover:text-rose-500">
                    <X size={18} />
                </button>
            </div>
        </div>
        
        <p 
          className="text-base text-gray-700 dark:text-gray-300 min-h-[72px] leading-relaxed font-medium cursor-pointer"
          onClick={handleFinishTyping}
        >
          {displayedText}
          {isTyping && <span className="inline-block w-2 h-5 ml-1 bg-emerald-500 animate-pulse"></span>}
        </p>
        
        <div className="mt-5 flex justify-between items-center">
            <span className="text-xs font-bold text-gray-400">
                {MASCOT_NAME} • Click text to speed up
            </span>
            <button 
              onClick={handleDismiss}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold uppercase tracking-widest rounded-xl transition-all active:scale-95"
            >
              Got it!
              <ChevronRight size={16} />
            </button>
        </div>
      </div>

      {/* Mascot Image — half-body size */}
      <div className="relative w-48 h-72 flex-shrink-0 animate-in slide-in-from-right-8 duration-700">
        <div className="absolute inset-0 bg-emerald-500/10 blur-2xl rounded-full"></div>
        <Image 
          src={currentStep.image || "/mascot-guide.png"} 
          alt={`${MASCOT_NAME} - ScholarFlow Guide`} 
          fill
          className="object-contain object-bottom drop-shadow-2xl hover:scale-105 transition-transform duration-500 relative z-10"
        />
      </div>
    </div>
  );
}
