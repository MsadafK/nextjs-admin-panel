import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { FontsProvider } from './contexts/FontsContext';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import ClientLayoutWrapper from './components/ClientLayoutWrapper';
import './globals.css';

export const metadata = {
  title: {
    default: 'AdminPro — Workspace Dashboard',
    template: '%s | AdminPro',
  },
  description: 'AdminPro workspace console for managing users, products, orders, and operations.',
  applicationName: 'AdminPro',
  icons: { icon: '/favicon.svg' },
  metadataBase: new URL('https://adminpro.app'),
  openGraph: {
    title: 'AdminPro — Workspace Dashboard',
    description: 'Manage your workspace, team, catalog, and operations in one place.',
    siteName: 'AdminPro',
    type: 'website',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className="min-h-screen font-sans antialiased bg-background text-foreground"
        suppressHydrationWarning
      >
        <ThemeProvider>
          <LanguageProvider>
            <FontsProvider>
              <ToastProvider>
                <AuthProvider>
                  <ClientLayoutWrapper>{children}</ClientLayoutWrapper>
                </AuthProvider>
              </ToastProvider>
            </FontsProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
