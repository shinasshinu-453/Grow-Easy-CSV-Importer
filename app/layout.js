import './globals.css'
import { Providers } from './providers'

export const metadata = {
  title:       'GrowEasy AI CSV Importer — Any CSV → CRM Leads',
  description: 'Upload any CSV file — Facebook Leads, Google Ads, Excel exports — and let AI intelligently extract clean, structured GrowEasy CRM records in seconds.',
  keywords:    'CRM, CSV importer, lead generation, GrowEasy, AI, Gemini',
  openGraph: {
    title:       'GrowEasy AI CSV Importer',
    description: 'Upload any CSV and let AI extract structured CRM leads automatically.',
    type:        'website',
  },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Suppress DataCloneError from PerformanceServerTiming in dev */}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.addEventListener("error",function(e){if(e.error instanceof DOMException&&e.error.name==="DataCloneError"&&e.message&&e.message.includes("PerformanceServerTiming")){e.stopImmediatePropagation();e.preventDefault()}},true);`,
          }}
        />
        {/* Google Fonts — Inter */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
