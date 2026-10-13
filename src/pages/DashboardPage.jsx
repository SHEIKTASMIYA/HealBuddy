import { FileText, Stethoscope, Mic, MapPin, Pill, History, ClipboardList } from 'lucide-react'
import FeatureCard from '../components/ui/FeatureCard.jsx'
import Card from '../components/ui/Card.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { getGreeting } from '../lib/voiceAssistantLogic.js'
import { useVoiceAssistant } from '../context/VoiceAssistantContext.jsx'

export default function DashboardPage() {
  let openAssistant = null
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const va = useVoiceAssistant()
    openAssistant = va?.openAssistant
  } catch {
    // Graceful fallback if rendered outside provider in test runner
  }

  return (
    <div>
      {/* ─── Warm Welcome Hero Banner ────────────────────────────────────────── */}
      <section className="welcome-hero" aria-labelledby="welcome-hero-title">
        <div className="welcome-hero-header">
          <h1 id="welcome-hero-title">{getGreeting()}, welcome to HealBuddy</h1>
          <p>
            Your personal, caring health assistant is here to help you understand health information, manage medicines, and find the care you need.
          </p>
        </div>
        <div className="welcome-hero-actions">
          <Button
            to={openAssistant ? undefined : '/voice'}
            onClick={openAssistant || undefined}
            variant="primary"
            icon={Mic}
            className="welcome-talk-btn"
            aria-label="Talk to HealBuddy voice assistant"
          >
            Talk to HealBuddy
          </Button>
          <p className="welcome-hero-hint">
            Tap to ask health questions or ask HealBuddy to open any section by voice.
          </p>
        </div>
      </section>

      <div className="dashboard-greeting">
        <h2>How can HealBuddy help you today?</h2>
      </div>

      <section className="section" aria-labelledby="actions-title">
        <h2 id="actions-title" className="visually-hidden">Main actions</h2>
        <div className="grid-cards">
          <FeatureCard variant="primary" to="/reports" icon={FileText} title="Understand a Report" description="Get help with the words in your medical reports." />
          <FeatureCard variant="primary" to="/symptoms" icon={Stethoscope} title="Record Symptoms" description="Write down how you are feeling." />
          <FeatureCard variant="primary" to="/voice" icon={Mic} title="Voice Assistant" description="Ask your questions by speaking." />
          <FeatureCard variant="primary" to="/find-care" icon={MapPin} title="Find Care" description="Learn what kind of care to look for." />
        </div>
      </section>

      <section className="section" aria-labelledby="health-title">
        <h2 id="health-title" className="section-title">My health</h2>
        <div className="grid-cards">
          <FeatureCard to="/reports" icon={FileText} title="My Reports" description="Your saved reports" />
          <FeatureCard to="/medicines" icon={Pill} title="My Medicines" description="What you take and when" />
          <FeatureCard to="/history" icon={History} title="My Health History" description="Visits, tests and vaccines" />
        </div>
      </section>

      <section className="section" aria-labelledby="doctor-title">
        <h2 id="doctor-title" className="section-title">For my doctor</h2>
        <div className="grid-cards">
          <FeatureCard to="/doctor-summary" icon={ClipboardList} title="Doctor Summary" description="A short summary to share at your visit" />
        </div>
      </section>

      <section className="section" aria-labelledby="activity-title">
        <h2 id="activity-title" className="section-title">Recent activity</h2>
        <EmptyState>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '1rem 0' }}>
            <h3 style={{ margin: 0, color: 'var(--color-text)' }}>Your health journey starts here</h3>
            <p style={{ margin: 0 }}>Add your first health record to begin organizing your information with HealBuddy.</p>
          </div>
        </EmptyState>
      </section>
    </div>
  )
}
