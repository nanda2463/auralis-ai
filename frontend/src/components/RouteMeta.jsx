import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const ROUTE_META = {
  '/': {
    title: 'Auralis AI — Cognitive Workspace, Study Studio & Mood Intelligence',
    description:
      'Auralis AI unites an interactive Three-Panel Study Studio, Living Environments, multi-model AI routing, computer vision, and emotional wellness analytics.',
    robots: 'index, follow',
  },
  '/login': {
    title: 'Sign In — Auralis AI',
    description: 'Sign in to your Auralis AI Cognitive Workspace.',
    robots: 'index, follow',
  },
  '/signup': {
    title: 'Create Account — Auralis AI',
    description: 'Create a free Auralis AI account for Study Studio, Focus Environments, and AI wellness insights.',
    robots: 'index, follow',
  },
  '/verify-otp': {
    title: 'Verify Account — Auralis AI',
    description: 'Verify your Auralis AI account.',
    robots: 'noindex, nofollow',
  },
  '/forgot-password': {
    title: 'Reset Password — Auralis AI',
    description: 'Reset your Auralis AI password securely.',
    robots: 'noindex, nofollow',
  },
};

function upsertMeta(name, content) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

const RouteMeta = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[pathname] || {
      title: 'Auralis AI Workspace',
      description: 'Private Auralis AI Cognitive Workspace.',
      robots: 'noindex, nofollow',
    };

    document.title = meta.title;
    upsertMeta('description', meta.description);
    upsertMeta('robots', meta.robots);

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && typeof window !== 'undefined') {
      const origin = window.location.origin.includes('localhost')
        ? 'https://auralis.ai'
        : window.location.origin;
      canonical.setAttribute('href', `${origin}${pathname}`);
    }
  }, [pathname]);

  return null;
};

export default RouteMeta;
