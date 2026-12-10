import { Link, useLocation } from 'react-router-dom';
import LanguageSwitcher from './LanguageSwitcher';
import { useLanguage } from '@/contexts/LanguageContext';
import { addLanguageToPath, removeLanguageFromPath } from '@/lib/language';
import { useTranslations } from '@/lib/translations';

export default function Header() {
  const location = useLocation();
  const pathname = location.pathname;
  const { currentLanguage } = useLanguage();
  const t = useTranslations(currentLanguage);

  const cleanPath = removeLanguageFromPath(pathname);

  const navigation: { name: string; href: string; active: boolean; external?: boolean }[] = [
    {
      name: t.nav.about,
      href: addLanguageToPath('/', currentLanguage),
      active: cleanPath === '/'
    },
    {
      name: t.nav.writing,
      href: addLanguageToPath('/writing', currentLanguage),
      active: cleanPath === '/writing'
    },
    {
      name: t.nav.tags,
      href: addLanguageToPath('/tags', currentLanguage),
      active: cleanPath === '/tags' || cleanPath.startsWith('/tags/')
    },
    {
      name: t.nav.feed,
      href: '/feed.xml',
      external: true,
      active: false
    },
  ];

  return (
    <header className="fixed top-0 left-0 w-full z-50 border-b border-border bg-background backdrop-blur-sm">
      <div className="max-w-4xl mx-auto px-4 py-4 flex items-center space-x-8">
        {/* Avatar */}
        <div className="flex items-center">
          <Link
            to={addLanguageToPath('/', currentLanguage)}
            aria-label={t.nav.home}
            className="flex items-center"
          >
            <img
              src="/favicon.svg?v=c3d842a9530a"
              alt=""
              className="w-10 h-10 rounded-full"
            />
          </Link>
        </div>

        {/* Navigation */}
        <nav className="flex items-center space-x-4 sm:space-x-6">
          {navigation.map((item) =>
            item.external ? (
              <a
                key={item.name}
                href={item.href}
                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground/80"
              >
                {item.name}
              </a>
            ) : (
              <Link
                key={item.name}
                to={item.href}
                className={`text-sm font-medium transition-colors hover:text-foreground/80 ${
                  item.active
                    ? 'text-foreground'
                    : 'text-muted-foreground'
                }`}
              >
                {item.name}
              </Link>
            )
          )}
        </nav>

        {/* Language Switcher */}
        <div className="ml-auto">
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}
