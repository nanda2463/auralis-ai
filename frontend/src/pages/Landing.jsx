import { MotionSelect } from '../context/MotionPreferences';
import { OrbitPreview } from '../components/ui/MotionDetails';
import Companion from '../components/Companion';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowRight, BookOpen, Check, Clock3, FileText, FolderOpen,
  House, Layers3, MessageSquare, Settings2, Sparkles, UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuralisLogo from '../components/AuralisLogo';
import { SurfaceCard } from '../components/ui/DesignSystem';
import './landing-design.css';

const sections = [
  ['study', 'Study Studio'],
  ['focus', 'Focus Mode'],
  ['personalize', 'Personalize'],
];

const previewNavigation = [
  [House, 'Home'],
  [MessageSquare, 'AI Assistant'],
  [BookOpen, 'Study Studio'],
  [Clock3, 'Focus'],
];

function Brand() {
  return (
    <Link className="landing-brand" to="/" aria-label="Auralis AI home">
      <AuralisLogo className="landing-brand-icon" />
      <span>Auralis AI</span>
    </Link>
  );
}

function ProductPreview() {
  return (
    <figure className="workspace-preview" aria-labelledby="workspace-preview-title">
      <figcaption className="workspace-preview-bar" id="workspace-preview-title">
        <span><AuralisLogo className="workspace-mark" /> Auralis Workspace</span>
        <span className="workspace-preview-label">Product preview</span>
      </figcaption>
      <div className="workspace-preview-body">
        <div className="workspace-preview-sidebar" aria-hidden="true">
          {previewNavigation.map(([Icon, label]) => (
            <div key={label} className={label === 'Study Studio' ? 'workspace-nav-active' : undefined}>
              <Icon size={15} /> <span>{label}</span>
            </div>
          ))}
        </div>
        <div className="workspace-preview-main">
          <div className="workspace-preview-heading">
            <span className="workspace-preview-room"><BookOpen size={15} aria-hidden="true" /> Study Studio</span>
            <span className="workspace-preview-topic">Biology</span>
          </div>
          <div className="workspace-preview-columns">
            <div className="workspace-preview-panel">
              <div className="workspace-preview-panel-title"><FolderOpen size={14} aria-hidden="true" /> Study Resources</div>
              <div className="workspace-upload">
                <UploadCloud size={17} aria-hidden="true" /> Upload notes or slides
              </div>
              <div className="workspace-resource">
                <FileText size={16} aria-hidden="true" />
                <div><strong>Cell biology.pdf</strong><span>Lecture notes</span></div>
                <Check size={13} aria-hidden="true" />
              </div>
            </div>
            <div className="workspace-preview-panel">
              <div className="workspace-preview-panel-title"><Sparkles size={14} aria-hidden="true" /> Ask From Your Notes</div>
              <p className="workspace-question">How do cells make ATP?</p>
              <p className="workspace-answer">Mitochondria produce most of a cell’s ATP by using energy from nutrients.</p>
              <span className="workspace-source"><FileText size={12} aria-hidden="true" /> Cell biology.pdf</span>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}

function WorkflowCard({ id, icon: Icon, title, description, link, action, children }) {
  return (
    <SurfaceCard className="landing-workflow" hover={false}>
      <section id={id} aria-labelledby={id + '-title'}>
        <div className="landing-workflow-icon"><Icon size={21} aria-hidden="true" /></div>
        <h3 id={id + '-title'}>{title}</h3>
        <p>{description}</p>
        {children}
        <Link className="landing-text-link" to={link}>{action} <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    </SurfaceCard>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const destination = user ? '/dashboard' : '/signup';
  const action = user ? 'Open your workspace' : 'Get started';

  return (
    <div className="landing">
      <a className="landing-skip" href="#landing-main">Skip to content</a>
      <header className="landing-header">
        <nav className="landing-container landing-nav" aria-label="Main navigation">
          <div className="landing-brand"><Companion /><Link to="/" aria-label="Auralis AI home">Auralis AI</Link></div>
          <div className="landing-nav-sections">
            {sections.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
          </div>
          <div className="landing-nav-actions">
            {!user && <Link className="landing-signin" to="/login">Sign in</Link>}
            <Link className="btn-primary landing-nav-cta" to={destination}>{user ? 'Workspace' : 'Get started'} <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
        </nav>
      </header>
      <main id="landing-main" tabIndex={-1}>
        <section className="landing-container landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow"><Sparkles size={15} aria-hidden="true" /> Your AI study and focus workspace</p>
            <h1 id="landing-title">Learn deeply.<br /><span>Focus clearly.</span></h1>
            <p className="landing-lede">Get answers from your notes, turn study material into revision tools, and make time for focused work in one workspace.</p>
            <div className="landing-actions">
              <Link className="btn-primary landing-action" to={destination}>{action} <ArrowRight size={17} aria-hidden="true" /></Link>
              <a className="btn-secondary landing-action" href="#workflow">Explore the tools <ArrowDown size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <OrbitPreview><ProductPreview /></OrbitPreview>
        </section>

        <section id="workflow" className="landing-container landing-workflows" aria-labelledby="workflow-title">
          <div className="landing-section-title">
            <h2 id="workflow-title">A place to study and a place to focus</h2>
            <p>Keep your materials, study questions, tasks, and focus sessions together.</p>
          </div>
          <div className="landing-workflow-grid">
            <WorkflowCard
              id="study" icon={BookOpen} title="Study Studio"
              description="Upload PDFs, slides, and documents. Ask the AI about a specific topic, then turn the same material into revision notes or a practice quiz."
              link={user ? '/study' : '/signup'} action={user ? 'Open Study Studio' : 'Try Study Studio'}
            >
              <div className="landing-feature-demo study-demo">
                <div className="landing-demo-file"><FileText size={17} aria-hidden="true" /><strong>Lecture notes.pdf</strong><span>PDF</span></div>
                <div className="landing-demo-options"><span><MessageSquare size={14} aria-hidden="true" /> Ask a question</span><span><Layers3 size={14} aria-hidden="true" /> Make a quiz</span></div>
              </div>
            </WorkflowCard>
            <WorkflowCard
              id="focus" icon={Clock3} title="Focus Mode"
              description="Set a Pomodoro or deep-work timer, choose an ambient soundscape, and track the time you spend on the task at hand."
              link={user ? '/focus' : '/signup'} action={user ? 'Open Focus Mode' : 'Try Focus Mode'}
            >
              <div className="landing-feature-demo focus-demo">
                <span className="focus-demo-ring" aria-hidden="true"><Clock3 size={22} /></span>
                <div><span>Pomodoro</span><strong>25:00</strong></div>
                <span className="focus-demo-sound">Calm Mind</span>
              </div>
            </WorkflowCard>
          </div>
          <SurfaceCard className="landing-personal-card" hover={false}>
            <section id="personalize" aria-labelledby="personal-title">
              <div className="landing-personal-copy">
                <div className="landing-workflow-icon"><Settings2 size={21} aria-hidden="true" /></div>
                <h3 id="personal-title">Make the workspace yours</h3>
                <p>Pick a Living Environment, switch between light and dark themes, and choose the AI provider you want to use.</p>
                <Link className="landing-text-link" to={user ? '/environments' : '/signup'}>Explore personalization <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
              <figure className="landing-environment">
                <img src="/environments/arctic_aurora.jpg" alt="Green aurora over a snowy mountain landscape" loading="lazy" decoding="async" width="800" height="450" />
                <figcaption><Sparkles size={14} aria-hidden="true" /> Arctic Aurora</figcaption>
              </figure>
            </section>
          </SurfaceCard>
        </section>

        <section className="landing-container landing-questions" aria-labelledby="questions">
          <h2 id="questions">Before your first session</h2>
          <div>
            <details>
              <summary>Do I need an AI subscription?</summary>
              <p>For AI answers, connect your own API key in AI Model Manager. Your provider sets its rates and limits. Check API pricing separately from any chat subscription.</p>
            </details>
            <details>
              <summary>Who can process my notes?</summary>
              <p>Auralis stores uploaded study material. Your questions and relevant document text may go to your selected provider. Check its privacy terms and leave sensitive information out.</p>
            </details>
            <details>
              <summary>How should I check an answer?</summary>
              <p>Compare the explanation with your course material. Try a similar problem on your own before moving on. AI can make mistakes.</p>
            </details>
          </div>
        </section>

        <section className="landing-container landing-closing" aria-labelledby="landing-closing-title">
          <div>
            <h2 id="landing-closing-title">Ready for your next study session?</h2>
            <p>Bring a document or start with a question.</p>
          </div>
          <Link className="btn-primary landing-action" to={destination}>{action} <ArrowRight size={17} aria-hidden="true" /></Link>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <Brand />
          <nav aria-label="Footer navigation">
            {sections.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
            {!user && <Link to="/login">Sign in</Link>}
          </nav>
          <label className="motion-choice landing-motion">Motion <MotionSelect /></label>
          <small>© {new Date().getFullYear()} Auralis AI</small>
        </div>
      </footer>
    </div>
  );
}
