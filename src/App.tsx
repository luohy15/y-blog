import { lazy, Suspense, type ReactElement } from 'react';
import { Routes, Route } from 'react-router-dom';
import { LanguageProvider } from './contexts/LanguageContext';
import HtmlLangUpdater from './components/HtmlLangUpdater';
import MarkdownAlternateLink from './components/MarkdownAlternateLink';
import ScrollToTop from './components/ScrollToTop';
import Header from './components/Header';
import { routeTable, type AppPage } from './lib/routes';

const HomePage = lazy(() => import('./pages/HomePage'));
const WritingPage = lazy(() => import('./pages/WritingPage'));
const TagsPage = lazy(() => import('./pages/TagsPage'));
const PostPageRoute = lazy(() => import('./pages/PostPageRoute'));

const pages: Record<AppPage, ReactElement> = {
  home: <HomePage />,
  writing: <WritingPage />,
  tags: <TagsPage />,
  post: <PostPageRoute />,
};

const pageFallback = (
  <div className="min-h-screen bg-background flex items-center justify-center">
    <div className="text-muted-foreground">Loading...</div>
  </div>
);

export default function App() {
  return (
    <LanguageProvider>
      <HtmlLangUpdater />
      <MarkdownAlternateLink />
      <ScrollToTop />
      <div className="min-h-screen bg-background font-sans antialiased">
        <Header />
        <main className="flex-1 pt-20">
          <Suspense fallback={pageFallback}>
            <Routes>
              {routeTable.map((route) => (
                <Route key={route.path} path={route.path} element={pages[route.page]} />
              ))}
            </Routes>
          </Suspense>
        </main>
      </div>
    </LanguageProvider>
  );
}
