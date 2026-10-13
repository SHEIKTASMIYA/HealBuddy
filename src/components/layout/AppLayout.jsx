import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate, Navigate } from 'react-router-dom'
import { Menu, Mic } from 'lucide-react'
import { supabase } from '../../lib/supabase.js'
import { fetchUserProfile, isProfileComplete } from '../../lib/profile.js'
import { shouldShowPersistentTalk } from '../../lib/voiceAssistantLogic.js'
import {
  VoiceAssistantProvider,
  useVoiceAssistant,
} from '../../context/VoiceAssistantContext.jsx'
import SharedVoiceAssistantModal from '../voice/SharedVoiceAssistantModal.jsx'
import Sidebar from './Sidebar.jsx'
import Logo from '../ui/Logo.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import ErrorBoundary from '../ui/ErrorBoundary.jsx'

function AppShell({
  menuOpen,
  setMenuOpen,
  logoutOpen,
  setLogoutOpen,
  handleLogout,
}) {
  const { openAssistant, isOpen } = useVoiceAssistant()
  const location = useLocation()
  const showTalkButton = shouldShowPersistentTalk(location.pathname)

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <Sidebar
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        onLogout={() => {
          setMenuOpen(false)
          setLogoutOpen(true)
        }}
      />
      {menuOpen && (
        <div
          className="drawer-overlay"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="app-content">
        <header className="topbar">
          <button
            type="button"
            className="icon-button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="sidebar"
          >
            <Menu size={26} aria-hidden="true" />
          </button>
          <Logo to="/dashboard" />
          {showTalkButton && (
            <button
              type="button"
              onClick={() => openAssistant({ autoListen: true })}
              className="topbar-talk-btn"
              aria-label="Talk to HealBuddy voice assistant"
            >
              <Mic size={20} aria-hidden="true" />
              <span>Talk</span>
            </button>
          )}
        </header>

        <main id="main-content" className="app-main" tabIndex={-1}>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
          <p className="disclaimer">
            HealBuddy shares general health information to help you understand and
            organize it. It does not diagnose conditions and does not replace a
            doctor. In an emergency, contact your local emergency number.
          </p>
        </main>
      </div>

      {showTalkButton && !isOpen && (
        <div className="floating-talk-container">
          <button
            type="button"
            onClick={() => openAssistant({ autoListen: true })}
            className="floating-talk-btn"
            aria-label="Talk to HealBuddy voice assistant"
          >
            <Mic size={22} aria-hidden="true" />
            <span className="floating-talk-label">Talk to HealBuddy</span>
          </button>
        </div>
      )}

      {/* Shared Voice Assistant Experience */}
      <SharedVoiceAssistantModal />

      <Modal
        isOpen={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title="Log out of HealBuddy?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLogoutOpen(false)}>
              Stay logged in
            </Button>
            <Button onClick={handleLogout}>Log out</Button>
          </>
        }
      >
        <p>You can log back in at any time.</p>
      </Modal>
    </div>
  )
}

export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [session, setSession] = useState(undefined)
  const [profileComplete, setProfileComplete] = useState(undefined)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    async function evaluateAuth(currentSession) {
      setSession(currentSession)
      if (currentSession?.user) {
        const { profile } = await fetchUserProfile(currentSession.user.id)
        setProfileComplete(isProfileComplete(profile))
      } else {
        setProfileComplete(false)
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      evaluateAuth(session)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      evaluateAuth(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  // When the page changes: close the phone menu and scroll to the top
  useEffect(() => {
    setMenuOpen(false)
    window.scrollTo(0, 0)
  }, [location.pathname])

  async function handleLogout() {
    setLogoutOpen(false)
    await supabase.auth.signOut()
    navigate('/')
  }

  // Still verifying auth session or profile on initial load
  if (session === undefined || (session && profileComplete === undefined)) {
    return null
  }

  // Not authenticated: redirect to login
  if (!session) {
    return <Navigate to="/login" replace />
  }

  // Profile not completed: redirect to profile setup
  if (!profileComplete) {
    return <Navigate to="/profile-setup" replace />
  }

  return (
    <VoiceAssistantProvider>
      <AppShell
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
        logoutOpen={logoutOpen}
        setLogoutOpen={setLogoutOpen}
        handleLogout={handleLogout}
      />
    </VoiceAssistantProvider>
  )
}
