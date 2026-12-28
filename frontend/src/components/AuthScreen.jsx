import { Link } from 'react-router-dom';
import Companion from './Companion';

export default function AuthScreen({ title, description, children }) {
  return (
    <main className="auth-screen">
      <section className="glass-panel auth-card" aria-labelledby="auth-title">
        <header className="mb-6 text-center sm:mb-8">
          <div className="companion-brand">
            <Companion />
            <Link to="/" aria-label="Auralis AI home">Auralis AI</Link>
          </div>
          <h1 id="auth-title" className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="auth-description">{description}</p>
        </header>
        {children}
      </section>
    </main>
  );
}
