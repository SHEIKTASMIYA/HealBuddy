import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, X, FileText, Stethoscope, Pill, History, MapPin, ClipboardList, UserCheck } from 'lucide-react'
import { signInToDemoAccount } from '../lib/demoAuth.js'
import Logo from '../components/ui/Logo.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import Notice from '../components/ui/Notice.jsx'

const features = [
  { icon: FileText, title: 'Understand your reports', text: 'Keep your medical reports in one place and get help with the words you do not know.' },
  { icon: Stethoscope, title: 'Record your symptoms', text: 'Write down what you feel, when it started and how strong it is, so you do not forget.' },
  { icon: Pill, title: 'Keep track of medicines', text: 'See what you take, when you take it and any notes from your doctor.' },
  { icon: History, title: 'Organize your health history', text: 'Past visits, tests and vaccines in a simple timeline.' },
  { icon: MapPin, title: 'Find the right kind of care', text: 'Learn whether to seek emergency help, urgent care or a regular visit.' },
  { icon: ClipboardList, title: 'Prepare for your doctor visit', text: 'Turn your notes into a clear summary you can show or print.' },
]

const steps = [
  { title: 'Add your information', text: 'Write down symptoms, medicines and reports at your own pace.' },
  { title: 'Understand it better', text: 'See your health information in clear, everyday language.' },
  { title: 'Take it to your doctor', text: 'Share a short summary so your visit is easier and more useful.' },
]

export default function LandingPage() {
  const navigate = useNavigate()
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoError, setDemoError] = useState(null)
  const inFlightRef = useRef(false)

  async function handleDemoLogin() {
    if (inFlightRef.current) return

    setDemoError(null)
    inFlightRef.current = true
    setDemoLoading(true)

    try {
      const result = await signInToDemoAccount()
      inFlightRef.current = false
      setDemoLoading(false)

      if (!result.ok) {
        setDemoError(result.error)
        return
      }

      navigate(result.redirectTo)
    } catch {
      inFlightRef.current = false
      setDemoLoading(false)
      setDemoError('Unable to sign in to the demo account right now. Please try again or log in with your own account.')
    }
  }

  return (
    <div>
      <header className="landing-header container">
        <Logo />
        <nav className="landing-actions" aria-label="Account">
          <Button to="/login" variant="ghost">Log in</Button>
          <Button to="/signup">Sign up</Button>
        </nav>
      </header>

      <main>
        <section className="hero container" aria-labelledby="hero-title">
          <div className="hero-content">
            <h1 id="hero-title">Understand your health information.</h1>
            <p className="hero-lead">
              Organize your health history. Be better prepared for professional care. HealBuddy is a calm,
              simple place to keep your health information and make sense of it.
            </p>
            <div className="hero-actions">
              <Button to="/signup">Create a free account</Button>
              <Button to="/login" variant="secondary">I already have an account</Button>
            </div>
          </div>

          <div className="hero-side">
            <Card title="What you can do today" icon={Check}>
              <ul className="checklist">
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Write down how you are feeling</span></li>
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Keep reports and medicines together</span></li>
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Get ready for your next doctor visit</span></li>
              </ul>
            </Card>

            <div className="hero-demo-card">
              <p className="hero-demo-text">
                Explore HealBuddy using our demo account. No registration required.
              </p>

              {demoError && (
                <Notice variant="warning" role="alert">{demoError}</Notice>
              )}

              <Button
                type="button"
                variant="secondary"
                icon={UserCheck}
                className="btn-block hero-demo-btn"
                onClick={handleDemoLogin}
                disabled={demoLoading}
                aria-busy={demoLoading}
              >
                {demoLoading ? 'Signing into demo…' : 'Demo login for the easy access'}
              </Button>
            </div>
          </div>
        </section>

        <section className="landing-section container" aria-labelledby="features-title">
          <h2 id="features-title">Everything in one simple place</h2>
          <div className="grid-cards">
            {features.map(({ icon, title, text }) => (
              <Card key={title} title={title} icon={icon} headingLevel={3}>
                <p>{text}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="landing-section container" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="steps">
            {steps.map(({ title, text }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-section container" aria-labelledby="trust-title">
          <h2 id="trust-title">What HealBuddy is, and what it is not</h2>
          <div className="trust-grid">
            <Card title="HealBuddy helps you" headingLevel={3}>
              <ul className="checklist">
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Understand general health information</span></li>
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Keep your health records organized</span></li>
                <li className="is-yes"><Check size={20} aria-hidden="true" /><span>Know when and where to look for professional care</span></li>
              </ul>
            </Card>
            <Card title="HealBuddy does not" headingLevel={3}>
              <ul className="checklist">
                <li className="is-no"><X size={20} aria-hidden="true" /><span>Tell you what illness you have</span></li>
                <li className="is-no"><X size={20} aria-hidden="true" /><span>Replace a visit to a doctor</span></li>
                <li className="is-no"><X size={20} aria-hidden="true" /><span>Give emergency help</span></li>
              </ul>
            </Card>
          </div>
        </section>
      </main>

      <footer className="landing-footer container">
        <p>
          HealBuddy shares general health information only. It does not diagnose conditions or replace professional
          medical care. In an emergency, contact your local emergency number.
        </p>
      </footer>
    </div>
  )
}
