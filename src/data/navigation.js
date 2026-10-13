import {
  LayoutDashboard,
  FileText,
  Stethoscope,
  Pill,
  History,
  Mic,
  MapPin,
  ClipboardList,
  User,
} from 'lucide-react'

// One list used by the sidebar. To add a page to the menu, add a line here.
export const mainNav = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/reports', label: 'My Reports', icon: FileText },
  { to: '/symptoms', label: 'Record Symptoms', icon: Stethoscope },
  { to: '/medicines', label: 'My Medicines', icon: Pill },
  { to: '/history', label: 'My Health History', icon: History },
  { to: '/voice', label: 'Voice Assistant', icon: Mic },
  { to: '/find-care', label: 'Find Care', icon: MapPin },
  { to: '/doctor-summary', label: 'Doctor Summary', icon: ClipboardList },
  { to: '/profile', label: 'My Profile', icon: User },
]
