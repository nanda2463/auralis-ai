import { Link } from 'react-router-dom';
import AuralisLogo from './AuralisLogo';

export default function AuthScreen({ title, description, children }) {
  return (
    <main className="auth-screen">
      <section className="glass-panel auth-card" aria-labelledby="auth-title">
        <header className="mb-6 text-center sm:mb-8">
          <Link className="auth-brand" to="/" aria-label="Auralis AI home">
            <AuralisLogo className="w-11 h-11" />
          </Link>
          <h1 id="auth-title" className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="auth-description">{description}</p>
        </header>
        {children}
      </section>
    </main>
  );
}
