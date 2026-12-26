import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Headphones, HeartPulse, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuralisLogo from '../components/AuralisLogo';
import './landing-design.css';
import './landing-design.css';

const features = [
  { number: '01', icon: BookOpen, title: 'Study with context', description: 'Bring your materials together, ask questions, and make time for revision.' },
  { number: '02', icon: Headphones, title: 'Find your focus', description: 'Set aside time for focused work with a session that fits your day.' },
  { number: '03', icon: HeartPulse, title: 'Make room to reflect', description: 'Check in with your mood and keep a private journal alongside your work.' },
];

export default function Landing() {
  const { user } = useAuth();
  const destination = user ? '/dashboard' : '/signup';
  const action = user ? 'Open your workspace' : 'Create your account';

  return (
    <div className="landing-design">
      <a className="landing-skip" href="#landing-main">Skip to content</a>
      <header className="landing-header">
        <nav className="landing-nav" aria-label="Main navigation">
          <Link to="/" aria-label="Auralis home"><AuralisLogo className="w-9 h-9" showWordmark /></Link>
          <div className="landing-nav-actions">
            {!user && <Link className="landing-signin" to="/login">Sign in</Link>}
            <Link className="landing-button landing-button-small" to={destination}>{user ? 'Open workspace' : 'Get started'} <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </nav>
      </header>
      <main id="landing-main">
        <section className="landing-hero landing-container">
          <div className="landing-hero-copy">
            <p className="landing-kicker"><span /> YOUR SPACE TO STUDY AND REFLECT</p>
            <h1>Find your focus.<br />Make space to grow.</h1>
            <p className="landing-lede">Auralis brings study tools, focused sessions, and moments of reflection together in one place.</p>
            <Link className="landing-button" to={destination}>{action} <ArrowRight size={18} aria-hidden="true" /></Link>
            <p className="landing-caption">Built for the way you learn, one day at a time.</p>
          </div>
          <div className="landing-preview" aria-label="A preview of the Auralis workspace">
            <div className="landing-preview-top"><span><Sparkles size={16} aria-hidden="true" /> YOUR WORKSPACE</span><span>01 / TODAY</span></div>
            <div className="landing-preview-content">
              <span className="landing-preview-label">A LITTLE EACH DAY</span>
              <strong>What would you like<br />to focus on?</strong>
              <div className="landing-preview-items"><span><BookOpen size={18} /> Study</span><span><Headphones size={18} /> Focus</span><span><HeartPulse size={18} /> Reflect</span></div>
            </div>
            <div className="landing-preview-footer"><span>AURALIS AI</span><span>YOUR PACE, YOUR SPACE</span></div>
          </div>
        </section>
        <section className="landing-features landing-container" aria-labelledby="features-title">
          <div className="landing-section-heading"><div><p className="landing-kicker">A MORE THOUGHTFUL ROUTINE</p><h2 id="features-title">Everything you need<br />to make progress.</h2></div><p>From your first study session to a quiet check in, keep the things that matter close by.</p></div>
          <div className="landing-feature-grid">
            {features.map(({ number, icon: Icon, title, description }) => <article className="landing-feature" key={number}><div className="landing-feature-top"><Icon size={22} aria-hidden="true" /><span>{number}</span></div><h3>{title}</h3><p>{description}</p></article>)}
          </div>
        </section>
        <section className="landing-statement landing-container"><p className="landing-kicker">A LITTLE SPACE FOR YOU</p><h2>Good work starts with<br /><span>a little breathing room.</span></h2><Link className="landing-button" to={destination}>{action} <ArrowRight size={18} aria-hidden="true" /></Link></section>
      </main>
      <footer className="landing-footer landing-container"><span>© {new Date().getFullYear()} Auralis AI</span><span>Study. Focus. Reflect.</span></footer>
    </div>
  );
}
